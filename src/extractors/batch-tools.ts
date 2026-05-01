import type { McpSession } from '../mcp/mcp-client.js';
import { chunk } from './parse-response.js';

const BATCH_PARAM_KEYS = [
    ['identifiers'],
    ['ids'],
    ['material_ids'],
    ['workstream_summary_ids'],
    ['summary_ids'],
    ['annotation_ids'],
    ['workstream_event_ids'],
    ['event_ids'],
    ['batch_identifiers']
] as const;

export async function callToolWithIdBatch(
    session: McpSession,
    toolName: string,
    ids: string[],
    batchSize: number,
    extraArgs: Record<string, unknown> = {}
): Promise<unknown[]> {
    const batches = chunk(ids, batchSize);
    const merged: unknown[] = [];
    for (const batch of batches) {
        let lastErr: unknown;
        let parsed: unknown = null;
        for (const keys of BATCH_PARAM_KEYS) {
            const args: Record<string, unknown> = { ...extraArgs };
            args[keys[0]] = batch;
            try {
                parsed = await session.callToolJson(toolName, args);
                lastErr = null;
                break;
            } catch (e) {
                lastErr = e;
            }
        }
        if (lastErr) throw lastErr;
        merged.push(parsed);
    }
    return merged;
}
