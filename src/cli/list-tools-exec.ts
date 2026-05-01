import { connectMcp } from '../mcp/connect.js';
import { McpSession } from '../mcp/mcp-client.js';
import { assertHttpAllowed } from '../util/http-allow.js';
import { parseHeaderLines } from '../util/headers.js';

export async function executeListTools(options: {
    url: string;
    headers: string[];
    timeout: number;
    allowHttp: boolean;
    format: 'text' | 'json';
}): Promise<void> {
    assertHttpAllowed(new URL(options.url), options.allowHttp);
    const headers = parseHeaderLines(options.headers);
    const conn = await connectMcp({
        url: options.url,
        headers,
        timeoutMs: options.timeout * 1000
    });
    try {
        const session = new McpSession(conn.client, conn.transportKind);
        const names = await session.listToolNames();
        if (options.format === 'json') {
            console.log(JSON.stringify({ tools: names }, null, 2));
        } else {
            for (const n of names.sort()) {
                console.log(n);
            }
        }
    } finally {
        await conn.close();
    }
}
