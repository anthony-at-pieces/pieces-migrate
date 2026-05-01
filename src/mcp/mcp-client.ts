import type { Client } from '@modelcontextprotocol/sdk/client';
import { CallToolResultSchema, ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { toolResultToJson } from '../util/json-parse.js';
import { withRetry } from '../util/retry.js';

export class McpSession {
    constructor(
        private readonly client: Client,
        readonly transportKind: 'streamable-http' | 'sse'
    ) {}

    async listToolNames(): Promise<string[]> {
        const res = await this.client.request({ method: 'tools/list', params: {} }, ListToolsResultSchema);
        return res.tools.map(t => t.name);
    }

    async callToolJson(name: string, args: Record<string, unknown>): Promise<unknown> {
        const result = await withRetry(
            async () =>
                this.client.callTool(
                    {
                        name,
                        arguments: args
                    },
                    CallToolResultSchema
                ),
            {}
        );
        return toolResultToJson(result as CallToolResult);
    }
}
