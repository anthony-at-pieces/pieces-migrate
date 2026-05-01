import type { McpSession } from '../mcp/mcp-client.js';
import type { CreatePiecesMemoryArgs } from '../transformers/memory.js';
import { sha256Prefixed } from '../util/hash.js';

export interface WriteResult {
    fingerprint: string;
    raw?: unknown;
}

export async function writeMemory(session: McpSession, args: CreatePiecesMemoryArgs): Promise<WriteResult> {
    const payload: Record<string, unknown> = {
        summary_description: args.summary_description,
        summary: args.summary,
        connected_client: args.connected_client ?? 'pieces-migrate'
    };
    if (args.project) payload.project = args.project;
    if (args.files?.length) payload.files = args.files;
    if (args.externalLinks?.length) payload.externalLinks = args.externalLinks;

    const json = await session.callToolJson('create_pieces_memory', payload);
    const fingerprint = sha256Prefixed(JSON.stringify(json ?? {}));
    return { fingerprint, raw: json };
}
