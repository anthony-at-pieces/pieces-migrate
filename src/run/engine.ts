import { connectMcp } from '../mcp/connect.js';
import { McpSession } from '../mcp/mcp-client.js';
import { assertHttpAllowed } from '../util/http-allow.js';
import { parseHeaderLines } from '../util/headers.js';
import { resolveTimeWindow } from '../util/time-window.js';
import {
    classifyEndpoint,
    requiredMissingForMode,
    REQUIRED_WRITE_TOOL
} from '../capabilities/probe.js';
import { extractSummaries } from '../extractors/summaries.js';
import { extractEvents } from '../extractors/events.js';
import { extractAnnotations } from '../extractors/annotations.js';
import {
    annotationRowToMemory,
    contentHashForDedupe,
    eventRowToMemory,
    summaryRowToMemory
} from '../transformers/memory.js';
import { writeMemory } from '../writers/target.js';
import type { ManifestItem, RunManifest } from '../manifest/types.js';
import { itemComplete, loadManifest, newRunId, saveManifest } from '../manifest/store.js';
import type { MigrationStats, RunCliOptions } from './types.js';

export async function runMigration(opts: RunCliOptions): Promise<{ manifest: RunManifest; stats: MigrationStats }> {
    const t0 = Date.now();

    let sourceUrl = opts.sourceUrl;
    let targetUrl = opts.targetUrl;
    let mode = opts.mode;
    let window = resolveTimeWindow({
        from: opts.from,
        to: opts.to,
        last: opts.last,
        timezone: opts.timezone
    });

    let manifest: RunManifest;

    if (opts.resumePath) {
        manifest = await loadManifest(opts.resumePath);
        sourceUrl = manifest.sourceUrl;
        targetUrl = manifest.targetUrl;
        mode = manifest.mode;
        window = manifest.window;
        if (!manifest.dedupe) {
            manifest.dedupe = 'source-id';
        }
    } else {
        manifest = {
            runId: newRunId(),
            sourceUrl: opts.sourceUrl,
            targetUrl: opts.targetUrl,
            mode: opts.mode,
            window,
            dedupe: opts.dedupe,
            items: []
        };
    }

    assertHttpAllowed(new URL(sourceUrl), opts.allowHttp);
    assertHttpAllowed(new URL(targetUrl), opts.allowHttp);

    const sourceHeaders = parseHeaderLines(opts.sourceHeaders);
    const targetHeaders = parseHeaderLines(opts.targetHeaders);

    const sourceConn = await connectMcp({
        url: sourceUrl,
        headers: sourceHeaders,
        timeoutMs: opts.timeout * 1000
    });
    const targetConn = await connectMcp({
        url: targetUrl,
        headers: targetHeaders,
        timeoutMs: opts.timeout * 1000
    });

    try {
        const sourceSession = new McpSession(sourceConn.client, sourceConn.transportKind);
        const targetSession = new McpSession(targetConn.client, targetConn.transportKind);

        const sourceTools = await sourceSession.listToolNames();
        const targetTools = await targetSession.listToolNames();

        const srcReport = classifyEndpoint(sourceTools);
        const missingRead = requiredMissingForMode(srcReport, mode);
        if (missingRead.length) {
            throw new Error(`Source endpoint missing tools for ${mode} mode: ${missingRead.join(', ')}`);
        }
        if (!targetTools.includes(REQUIRED_WRITE_TOOL)) {
            throw new Error(`Target endpoint missing required tool: ${REQUIRED_WRITE_TOOL}`);
        }

        const stats: MigrationStats = {
            scanned: 0,
            transformed: 0,
            written: 0,
            skippedDuplicate: 0,
            failed: 0,
            elapsedMs: 0
        };

        const bySourceId = new Map(manifest.items.map(it => [it.sourceId, it]));

        const writtenHashes = new Set(
            manifest.items.filter(i => i.status === 'written' || i.status === 'skipped_duplicate').map(i => i.contentHash)
        );
        const writtenSourceIds = new Set(manifest.items.filter(i => itemComplete(i)).map(i => i.sourceId));

        const dedupeMode = opts.resumePath ? manifest.dedupe ?? opts.dedupe : opts.dedupe;

        const isDup = (sourceId: string, contentHash: string): boolean => {
            if (dedupeMode === 'off') return false;
            if (dedupeMode === 'content-hash') return writtenHashes.has(contentHash);
            return writtenSourceIds.has(sourceId);
        };

        const markDupSkipped = (item: ManifestItem, sourceId: string, contentHash: string) => {
            item.status = 'skipped_duplicate';
            stats.skippedDuplicate++;
            writtenHashes.add(contentHash);
            writtenSourceIds.add(sourceId);
        };

        if (mode === 'summaries') {
            const rows = await extractSummaries({
                session: sourceSession,
                window,
                batchSize: opts.batchSize,
                limit: opts.limit
            });
            stats.scanned = rows.length;

            for (const row of rows) {
                let item = bySourceId.get(row.sourceId);
                const args = summaryRowToMemory(row, {
                    sourceUrl,
                    projectPath: opts.projectPath
                });
                const contentHash = contentHashForDedupe({
                    markdown: args.summary,
                    created: row.created,
                    sourceIds: [row.sourceId, ...row.annotationIds]
                });

                if (!item) {
                    item = {
                        sourceType: row.sourceType,
                        sourceId: row.sourceId,
                        annotationIds: row.annotationIds,
                        contentHash,
                        status: 'planned'
                    };
                    manifest.items.push(item);
                    bySourceId.set(row.sourceId, item);
                }

                if (itemComplete(item)) {
                    continue;
                }

                if (opts.skipExisting && writtenSourceIds.has(row.sourceId)) {
                    markDupSkipped(item, row.sourceId, contentHash);
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                item.status = 'read';
                item.contentHash = contentHash;
                item.status = 'transformed';
                stats.transformed++;

                if (dedupeMode !== 'off' && isDup(row.sourceId, contentHash)) {
                    if (opts.overwritePolicy === 'skip') {
                        markDupSkipped(item, row.sourceId, contentHash);
                        if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                        continue;
                    }
                    if (opts.overwritePolicy === 'append-note') {
                        args.summary += `\n\n---\n\n_Duplicate migration note (source ${row.sourceId})_\n`;
                    }
                }

                if (opts.dryRun) {
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                try {
                    const wr = await writeMemory(targetSession, args);
                    item.status = 'written';
                    item.targetWriteFingerprint = wr.fingerprint;
                    item.error = undefined;
                    stats.written++;
                    writtenHashes.add(contentHash);
                    writtenSourceIds.add(row.sourceId);
                } catch (e) {
                    item.status = 'failed_write';
                    item.error = String(e);
                    stats.failed++;
                }

                if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
            }
        } else if (mode === 'events') {
            const rows = await extractEvents({
                session: sourceSession,
                window,
                batchSize: opts.batchSize,
                limit: opts.limit
            });
            stats.scanned = rows.length;

            for (const row of rows) {
                let item = bySourceId.get(row.sourceId);
                const args = eventRowToMemory(row, { sourceUrl, projectPath: opts.projectPath });
                const contentHash = contentHashForDedupe({
                    markdown: args.summary,
                    created: row.created,
                    sourceIds: [row.sourceId]
                });

                if (!item) {
                    item = {
                        sourceType: row.sourceType,
                        sourceId: row.sourceId,
                        contentHash,
                        status: 'planned'
                    };
                    manifest.items.push(item);
                    bySourceId.set(row.sourceId, item);
                }

                if (itemComplete(item)) continue;

                if (opts.skipExisting && writtenSourceIds.has(row.sourceId)) {
                    markDupSkipped(item, row.sourceId, contentHash);
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                item.status = 'read';
                item.contentHash = contentHash;
                item.status = 'transformed';
                stats.transformed++;

                if (dedupeMode !== 'off' && isDup(row.sourceId, contentHash)) {
                    if (opts.overwritePolicy === 'skip') {
                        markDupSkipped(item, row.sourceId, contentHash);
                        if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                        continue;
                    }
                    if (opts.overwritePolicy === 'append-note') {
                        args.summary += `\n\n---\n\n_Duplicate migration note_\n`;
                    }
                }

                if (opts.dryRun) {
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                try {
                    const wr = await writeMemory(targetSession, args);
                    item.status = 'written';
                    item.targetWriteFingerprint = wr.fingerprint;
                    item.error = undefined;
                    stats.written++;
                    writtenHashes.add(contentHash);
                    writtenSourceIds.add(row.sourceId);
                } catch (e) {
                    item.status = 'failed_write';
                    item.error = String(e);
                    stats.failed++;
                }

                if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
            }
        } else {
            const rows = await extractAnnotations({
                session: sourceSession,
                window,
                batchSize: opts.batchSize,
                limit: opts.limit,
                annotationType: opts.annotationType
            });
            stats.scanned = rows.length;

            for (const row of rows) {
                let item = bySourceId.get(row.sourceId);
                const args = annotationRowToMemory(row, { sourceUrl, projectPath: opts.projectPath });
                const contentHash = contentHashForDedupe({
                    markdown: args.summary,
                    created: row.created,
                    sourceIds: [row.sourceId]
                });

                if (!item) {
                    item = {
                        sourceType: row.sourceType,
                        sourceId: row.sourceId,
                        contentHash,
                        status: 'planned'
                    };
                    manifest.items.push(item);
                    bySourceId.set(row.sourceId, item);
                }

                if (itemComplete(item)) continue;

                if (opts.skipExisting && writtenSourceIds.has(row.sourceId)) {
                    markDupSkipped(item, row.sourceId, contentHash);
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                item.status = 'read';
                item.contentHash = contentHash;
                item.status = 'transformed';
                stats.transformed++;

                if (dedupeMode !== 'off' && isDup(row.sourceId, contentHash)) {
                    if (opts.overwritePolicy === 'skip') {
                        markDupSkipped(item, row.sourceId, contentHash);
                        if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                        continue;
                    }
                    if (opts.overwritePolicy === 'append-note') {
                        args.summary += `\n\n---\n\n_Duplicate migration note_\n`;
                    }
                }

                if (opts.dryRun) {
                    if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
                    continue;
                }

                try {
                    const wr = await writeMemory(targetSession, args);
                    item.status = 'written';
                    item.targetWriteFingerprint = wr.fingerprint;
                    item.error = undefined;
                    stats.written++;
                    writtenHashes.add(contentHash);
                    writtenSourceIds.add(row.sourceId);
                } catch (e) {
                    item.status = 'failed_write';
                    item.error = String(e);
                    stats.failed++;
                }

                if (opts.outManifest) await saveManifest(opts.outManifest, manifest);
            }
        }

        stats.elapsedMs = Date.now() - t0;

        if (opts.outManifest) {
            await saveManifest(opts.outManifest, manifest);
        }

        return { manifest, stats };
    } finally {
        await sourceConn.close();
        await targetConn.close();
    }
}
