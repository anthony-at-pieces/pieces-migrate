export type ItemStatus =
    | 'planned'
    | 'read'
    | 'transformed'
    | 'written'
    | 'skipped_duplicate'
    | 'failed_read'
    | 'failed_transform'
    | 'failed_write';

export interface ManifestItem {
    sourceType: string;
    sourceId: string;
    annotationIds?: string[];
    contentHash: string;
    status: ItemStatus;
    targetWriteFingerprint?: string;
    error?: string | null;
}

export interface RunManifest {
    runId: string;
    sourceUrl: string;
    targetUrl: string;
    mode: 'summaries' | 'events' | 'annotations';
    window: { from: string; to: string };
    /** Defaults to source-id when omitted (older manifests). */
    dedupe?: 'off' | 'source-id' | 'content-hash';
    items: ManifestItem[];
}
