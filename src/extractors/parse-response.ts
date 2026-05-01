/** Collect string IDs from loosely-typed Pieces MCP JSON */

export function collectStringIds(node: unknown, out: Set<string> = new Set(), depth = 0): Set<string> {
    if (depth > 20) return out;
    if (node === null || node === undefined) return out;
    if (typeof node === 'string') {
        const idLike =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(node) ||
            /^[0-9a-f-]{16,}$/i.test(node);
        if (idLike && node.length >= 16) out.add(node);
        return out;
    }
    if (Array.isArray(node)) {
        for (const x of node) collectStringIds(x, out, depth + 1);
        return out;
    }
    if (typeof node === 'object') {
        const o = node as Record<string, unknown>;
        const preferredKeys = ['id', 'identifier', 'material_id', 'summary_id', 'annotation_id', 'uuid'];
        for (const k of preferredKeys) {
            const v = o[k];
            if (typeof v === 'string') collectStringIds(v, out, depth + 1);
        }
        for (const v of Object.values(o)) {
            collectStringIds(v, out, depth + 1);
        }
    }
    return out;
}

/** Narrow IDs from material_identifiers-style payloads */
export function extractMaterialIds(data: unknown): string[] {
    if (!data || typeof data !== 'object') return [];
    const o = data as Record<string, unknown>;
    const lists = [o.identifiers, o.material_identifiers, o.ids, o.items, o.materials, o.results, o.data];
    const ids = new Set<string>();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            if (typeof item === 'string') {
                ids.add(item);
            } else if (item && typeof item === 'object') {
                const rec = item as Record<string, unknown>;
                const id =
                    (typeof rec.id === 'string' && rec.id) ||
                    (typeof rec.identifier === 'string' && rec.identifier) ||
                    (typeof rec.material_id === 'string' && rec.material_id);
                if (id) ids.add(id);
                else collectStringIds(item, ids);
            }
        }
    }
    if (ids.size === 0) {
        collectStringIds(data, ids);
    }
    return [...ids];
}

export function chunk<T>(arr: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
        out.push(arr.slice(i, i + size));
    }
    return out;
}

/** Flatten batch snapshot tool responses into row objects */
export function flattenSnapshotPayloads(parts: unknown[]): unknown[] {
    const out: unknown[] = [];
    for (const p of parts) {
        if (!p || typeof p !== 'object') continue;
        const o = p as Record<string, unknown>;
        const lists = [
            o.summaries,
            o.workstream_summaries,
            o.annotations,
            o.events,
            o.workstream_events,
            o.items,
            o.results,
            o.data,
            o.snapshots
        ];
        let pushed = false;
        for (const list of lists) {
            if (Array.isArray(list)) {
                out.push(...list);
                pushed = true;
            }
        }
        if (!pushed) out.push(p);
    }
    return out;
}

export function flattenUnknownList(data: unknown): unknown[] {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
        const o = data as Record<string, unknown>;
        for (const k of ['items', 'results', 'data', 'events']) {
            const v = o[k];
            if (Array.isArray(v)) return v;
        }
    }
    return [];
}
