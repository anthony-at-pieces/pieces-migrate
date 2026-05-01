/** Parse repeated `--header 'Name: Value'` flags */
export function parseHeaderLines(lines: string[] | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    if (!lines?.length) return out;
    for (const line of lines) {
        const idx = line.indexOf(':');
        if (idx <= 0) {
            throw new Error(`Invalid header format (expected 'Name: Value'): ${line}`);
        }
        const name = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();
        if (!name) throw new Error(`Invalid header name in: ${line}`);
        out[name] = value;
    }
    return out;
}

export function mergeHeaders(init: RequestInit | undefined, extra: Record<string, string>): RequestInit {
    const headers = new Headers(init?.headers ?? {});
    for (const [k, v] of Object.entries(extra)) {
        headers.set(k, v);
    }
    return { ...init, headers };
}
