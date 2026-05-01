import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** Extract JSON from MCP tool result (structuredContent or text JSON). */
export function toolResultToJson(result: CallToolResult): unknown {
    const sc = result.structuredContent;
    if (sc !== undefined && sc !== null) return sc;
    const parts = result.content ?? [];
    const texts: string[] = [];
    for (const p of parts) {
        if (p.type === 'text' && 'text' in p) {
            texts.push(p.text);
        }
    }
    const joined = texts.join('\n').trim();
    if (!joined) return null;
    try {
        return JSON.parse(joined) as unknown;
    } catch {
        return { _rawText: joined };
    }
}
