import { Client } from '@modelcontextprotocol/sdk/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { mergeHeaders } from '../util/headers.js';

export type TransportKind = 'streamable-http' | 'sse';

export interface ConnectOptions {
    url: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
    /** Prefer streamable HTTP unless URL looks like legacy SSE path */
    preferTransport?: TransportKind;
}

export interface ConnectedSession {
    client: Client;
    close: () => Promise<void>;
    transportKind: TransportKind;
}

function abortSignalTimeout(ms: number): AbortSignal {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    const timer = t as ReturnType<typeof setTimeout> & { unref?: () => void };
    timer.unref?.();
    return c.signal;
}

/** Detect transport from URL path (Pieces-style MCP URLs). */
export function inferTransportFromUrl(url: URL): TransportKind {
    const p = url.pathname.toLowerCase();
    if (p.includes('2024-11-05') && p.includes('sse')) return 'sse';
    return 'streamable-http';
}

async function connectStreamable(url: URL, opts: ConnectOptions): Promise<ConnectedSession> {
    const signal = opts.timeoutMs ? abortSignalTimeout(opts.timeoutMs) : undefined;
    const requestInit: RequestInit = signal ? { signal } : {};
    const merged = mergeHeaders(requestInit, opts.headers ?? {});
    const transport = new StreamableHTTPClientTransport(url, { requestInit: merged });
    const client = new Client({ name: 'pieces-migrate', version: '0.1.0' });
    await client.connect(transport);
    return {
        client,
        transportKind: 'streamable-http',
        close: async () => {
            await transport.close();
        }
    };
}

async function connectSse(url: URL, opts: ConnectOptions): Promise<ConnectedSession> {
    const signal = opts.timeoutMs ? abortSignalTimeout(opts.timeoutMs) : undefined;
    const requestInit: RequestInit = signal ? { signal } : {};
    const merged = mergeHeaders(requestInit, opts.headers ?? {});
    const transport = new SSEClientTransport(url, { requestInit: merged });
    const client = new Client({ name: 'pieces-migrate', version: '0.1.0' });
    await client.connect(transport);
    return {
        client,
        transportKind: 'sse',
        close: async () => {
            await transport.close();
        }
    };
}

/**
 * Connect to MCP endpoint. Tries streamable HTTP first when preferred,
 * then SSE fallback when streamable fails (optional explicit SSE URL).
 */
export async function connectMcp(opts: ConnectOptions): Promise<ConnectedSession> {
    const url = new URL(opts.url);
    const pref = opts.preferTransport ?? inferTransportFromUrl(url);

    if (pref === 'sse') {
        return connectSse(url, opts);
    }

    try {
        return await connectStreamable(url, opts);
    } catch (first) {
        try {
            const fallback = await connectSse(url, opts);
            return fallback;
        } catch {
            throw first;
        }
    }
}
