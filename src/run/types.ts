import type { RelativePeriod } from '../util/time-window.js';

export type { RelativePeriod };

export type MigrationMode = 'summaries' | 'events' | 'annotations';
export type DedupeMode = 'off' | 'source-id' | 'content-hash';
export type OverwritePolicy = 'skip' | 'append-note' | 'rewrite';
export type OutputFormat = 'text' | 'json';

export interface RunCliOptions {
    sourceUrl: string;
    targetUrl: string;
    mode: MigrationMode;
    from?: string;
    to?: string;
    last?: RelativePeriod;
    timezone?: string;
    annotationType?: string;
    limit?: number;
    batchSize: number;
    dryRun: boolean;
    resumePath?: string;
    dedupe: DedupeMode;
    skipExisting: boolean;
    overwritePolicy: OverwritePolicy;
    outManifest?: string;
    outReport?: string;
    format: OutputFormat;
    sourceHeaders: string[];
    targetHeaders: string[];
    timeout: number;
    allowHttp: boolean;
    projectPath?: string;
    debug: boolean;
    verbose: boolean;
}

export interface MigrationStats {
    scanned: number;
    transformed: number;
    written: number;
    skippedDuplicate: number;
    failed: number;
    elapsedMs: number;
}
