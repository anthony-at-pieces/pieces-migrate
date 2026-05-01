import type { McpSession } from '../mcp/mcp-client.js';
import { callToolWithIdBatch } from './batch-tools.js';
import { extractMaterialIds, flattenSnapshotPayloads } from './parse-response.js';

export interface AnnotationExportRow {
    sourceType: 'ANNOTATIONS';
    sourceId: string;
    created?: string;
    annotationType?: string;
    text: string;
    raw?: unknown;
}

function pickText(obj: Record<string, unknown>): string {
    const keys = ['text', 'body', 'content', 'markdown', 'value', 'annotation_text', 'description'];
    for (const k of keys) {
        const v = obj[k];
        if (typeof v === 'string' && v.trim()) return v;
    }
    return JSON.stringify(obj).slice(0, 16000);
}

export async function extractAnnotations(params: {
    session: McpSession;
    window: { from: string; to: string };
    batchSize: number;
    limit?: number;
    annotationType?: string;
}): Promise<AnnotationExportRow[]> {
    const { session, window, batchSize, limit, annotationType } = params;

    const idPayload = await session.callToolJson('material_identifiers', {
        material_type: 'ANNOTATIONS',
        created: { from: window.from, to: window.to }
    });
    let ids = extractMaterialIds(idPayload);
    if (limit !== undefined) ids = ids.slice(0, limit);

    const rawParts = await callToolWithIdBatch(session, 'annotations_batch_snapshot', ids, batchSize);
    const objs = flattenSnapshotPayloads(rawParts);

    const rows: AnnotationExportRow[] = [];
    for (const a of objs) {
        if (!a || typeof a !== 'object') continue;
        const obj = a as Record<string, unknown>;
        const sourceId = [obj.id, obj.annotation_id].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );
        if (!sourceId) continue;

        const typ =
            (typeof obj.annotation_type === 'string' && obj.annotation_type) ||
            (typeof obj.type === 'string' && obj.type) ||
            undefined;

        if (annotationType && typ && typ !== annotationType) continue;

        const created = [obj.created, obj.created_at, obj.timestamp].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );

        rows.push({
            sourceType: 'ANNOTATIONS',
            sourceId,
            created,
            annotationType: typ,
            text: pickText(obj),
            raw: obj
        });
    }
    return rows;
}
