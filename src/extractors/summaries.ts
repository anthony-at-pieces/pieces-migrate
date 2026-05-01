import type { McpSession } from '../mcp/mcp-client.js';
import { callToolWithIdBatch } from './batch-tools.js';
import { extractMaterialIds, collectStringIds, flattenSnapshotPayloads } from './parse-response.js';

export interface SummaryExportRow {
    sourceType: 'WORKSTREAM_SUMMARIES';
    sourceId: string;
    created?: string;
    summaryName?: string;
    annotationIds: string[];
    annotationTexts: { id: string; type?: string; text: string }[];
    relatedEventIds: string[];
    relatedSourceIds: string[];
    rawSummary?: unknown;
}

function pickText(obj: Record<string, unknown>): string {
    const keys = ['text', 'body', 'content', 'markdown', 'value', 'annotation_text', 'description'];
    for (const k of keys) {
        const v = obj[k];
        if (typeof v === 'string' && v.trim()) return v;
    }
    return JSON.stringify(obj).slice(0, 8000);
}

function annotationType(obj: Record<string, unknown>): string | undefined {
    const t = obj.annotation_type ?? obj.type ?? obj.kind;
    return typeof t === 'string' ? t : undefined;
}

const PREFERRED_TYPES = new Set(['SUMMARY', 'DESCRIPTION', 'HIERARCHICAL_TEMPORAL_SUMMARY', 'TEMPORAL']);

export async function extractSummaries(params: {
    session: McpSession;
    window: { from: string; to: string };
    batchSize: number;
    limit?: number;
    preferAnnotationTypes?: boolean;
}): Promise<SummaryExportRow[]> {
    const { session, window, batchSize, limit } = params;
    const preferTypes = params.preferAnnotationTypes ?? true;

    const idPayload = await session.callToolJson('material_identifiers', {
        material_type: 'WORKSTREAM_SUMMARIES',
        created: { from: window.from, to: window.to }
    });
    let ids = extractMaterialIds(idPayload);
    if (limit !== undefined) {
        ids = ids.slice(0, limit);
    }

    const rawParts = await callToolWithIdBatch(session, 'workstream_summaries_batch_snapshot', ids, batchSize);
    const summaryObjs = flattenSnapshotPayloads(rawParts);

    const rows: SummaryExportRow[] = [];

    for (const s of summaryObjs) {
        if (!s || typeof s !== 'object') continue;
        const obj = s as Record<string, unknown>;
        const sourceId =
            [obj.id, obj.summary_id, obj.workstream_summary_id].find(
                (x): x is string => typeof x === 'string' && x.length > 0
            );
        if (!sourceId) continue;

        const created = [obj.created, obj.created_at, obj.timestamp].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );
        const summaryName = [obj.name, obj.title].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );

        const annIdSet = new Set<string>();
        const direct = obj.annotation_ids ?? obj.annotations;
        if (Array.isArray(direct)) {
            for (const x of direct) {
                if (typeof x === 'string') annIdSet.add(x);
                else if (x && typeof x === 'object' && typeof (x as { id?: string }).id === 'string') {
                    annIdSet.add((x as { id: string }).id);
                }
            }
        }
        collectStringIds(obj.annotations, annIdSet);

        const annotationIds = [...annIdSet];
        let annotationParts: unknown[] = [];
        if (annotationIds.length > 0) {
            const annRaw = await callToolWithIdBatch(
                session,
                'annotations_batch_snapshot',
                annotationIds,
                batchSize
            );
            annotationParts = flattenSnapshotPayloads(annRaw);
        }

        const annotationTexts: { id: string; type?: string; text: string }[] = [];
        for (const a of annotationParts) {
            if (!a || typeof a !== 'object') continue;
            const ao = a as Record<string, unknown>;
            const aid = [ao.id, ao.annotation_id].find(
                (x): x is string => typeof x === 'string' && x.length > 0
            );
            if (!aid) continue;
            const typ = annotationType(ao);
            if (preferTypes && typ && !PREFERRED_TYPES.has(typ)) {
                continue;
            }
            annotationTexts.push({ id: aid, type: typ, text: pickText(ao) });
        }

        const relEvents = new Set<string>();
        const relSources = new Set<string>();
        collectStringIds(obj.related_event_ids ?? obj.event_ids, relEvents);
        collectStringIds(obj.related_source_ids ?? obj.source_ids, relSources);

        rows.push({
            sourceType: 'WORKSTREAM_SUMMARIES',
            sourceId,
            created,
            summaryName,
            annotationIds,
            annotationTexts,
            relatedEventIds: [...relEvents],
            relatedSourceIds: [...relSources],
            rawSummary: obj
        });
    }

    return rows;
}
