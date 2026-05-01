import type { McpSession } from '../mcp/mcp-client.js';
import { callToolWithIdBatch } from './batch-tools.js';
import { extractMaterialIds, flattenSnapshotPayloads } from './parse-response.js';

export interface EventExportRow {
    sourceType: 'WORKSTREAM_EVENTS';
    sourceId: string;
    created?: string;
    title?: string;
    body: string;
    raw?: unknown;
}

function pickBody(obj: Record<string, unknown>): string {
    const keys = ['text', 'body', 'content', 'description', 'message', 'detail', 'markdown'];
    for (const k of keys) {
        const v = obj[k];
        if (typeof v === 'string' && v.trim()) return v;
    }
    return JSON.stringify(obj).slice(0, 16000);
}

export async function extractEvents(params: {
    session: McpSession;
    window: { from: string; to: string };
    batchSize: number;
    limit?: number;
}): Promise<EventExportRow[]> {
    const { session, window, batchSize, limit } = params;

    const idPayload = await session.callToolJson('material_identifiers', {
        material_type: 'WORKSTREAM_EVENTS',
        created: { from: window.from, to: window.to }
    });
    let ids = extractMaterialIds(idPayload);
    if (limit !== undefined) ids = ids.slice(0, limit);

    const rawParts = await callToolWithIdBatch(session, 'workstream_events_batch_snapshot', ids, batchSize);
    const objs = flattenSnapshotPayloads(rawParts);

    const rows: EventExportRow[] = [];
    for (const e of objs) {
        if (!e || typeof e !== 'object') continue;
        const obj = e as Record<string, unknown>;
        const sourceId = [obj.id, obj.event_id, obj.workstream_event_id].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );
        if (!sourceId) continue;
        const created = [obj.created, obj.created_at, obj.timestamp].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );
        const title = [obj.title, obj.name].find(
            (x): x is string => typeof x === 'string' && x.length > 0
        );
        rows.push({
            sourceType: 'WORKSTREAM_EVENTS',
            sourceId,
            created,
            title,
            body: pickBody(obj),
            raw: obj
        });
    }
    return rows;
}
