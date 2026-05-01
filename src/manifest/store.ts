import { readFile, writeFile } from 'node:fs/promises';
import type { ManifestItem, RunManifest } from './types.js';

export async function loadManifest(path: string): Promise<RunManifest> {
    const raw = await readFile(path, 'utf8');
    return JSON.parse(raw) as RunManifest;
}

export async function saveManifest(path: string, manifest: RunManifest): Promise<void> {
    const text = JSON.stringify(manifest, null, 2);
    await writeFile(path, text, 'utf8');
}

export function newRunId(): string {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const rand = Math.random().toString(36).slice(2, 8);
    return `${ts}__${rand}`;
}

export function itemComplete(it: ManifestItem): boolean {
    return it.status === 'written' || it.status === 'skipped_duplicate';
}
