import type { SummaryExportRow } from '../extractors/summaries.js';
import type { EventExportRow } from '../extractors/events.js';
import type { AnnotationExportRow } from '../extractors/annotations.js';
import { VERSION } from '../version.js';
import { sha256Prefixed } from '../util/hash.js';

export interface CreatePiecesMemoryArgs {
    summary_description: string;
    summary: string;
    project?: string;
    files?: string[];
    /** Target tool often expects camelCase */
    externalLinks?: string[];
    connected_client?: string;
}

/** Extract http(s) URLs from markdown/text */
export function harvestUrls(text: string): string[] {
    const re = /\bhttps?:\/\/[^\s)\]>]+/gi;
    const found = text.match(re) ?? [];
    return [...new Set(found.map(u => u.replace(/[.,);]+$/, '')))];
}

/** Best-effort absolute paths */
export function harvestFilePaths(text: string): string[] {
    const win = text.match(/\b[a-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*[^\\/:*?"<>|\r\n]*/gi);
    const unix = text.match(/(?:\/(?:[\w.-]+))+>?/g);
    const combined = [...(win ?? []), ...(unix ?? [])];
    const filtered = combined.filter(p => p.startsWith('/') || /^[a-z]:\\/i.test(p));
    return [...new Set(filtered)].slice(0, 32);
}

function formatProvenance(params: {
    sourceUrl: string;
    sourceMaterialType: string;
    sourceSummaryId?: string;
    sourceIds: string[];
    annotationIds?: string[];
    originalCreated?: string;
}): string {
    const migratedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const lines = [
        '## Migrated From',
        '',
        `- Source MCP: \`${params.sourceUrl}\``,
        `- Source material type: \`${params.sourceMaterialType}\``
    ];
    if (params.sourceSummaryId) {
        lines.push(`- Source summary id: \`${params.sourceSummaryId}\``);
    }
    if (params.annotationIds?.length) {
        lines.push('- Source annotation ids:');
        for (const id of params.annotationIds) {
            lines.push(`  - \`${id}\``);
        }
    }
    lines.push(`- Source material ids:`);
    for (const id of params.sourceIds) {
        lines.push(`  - \`${id}\``);
    }
    if (params.originalCreated) {
        lines.push(`- Original created: \`${params.originalCreated}\``);
    }
    lines.push(`- Migrated at: \`${migratedAt}\``);
    lines.push(`- Migrator version: \`${VERSION}\``);
    return lines.join('\n');
}

export function summaryRowToMemory(
    row: SummaryExportRow,
    ctx: { sourceUrl: string; projectPath?: string }
): CreatePiecesMemoryArgs {
    const title =
        row.summaryName?.trim() ||
        `Workstream summary · ${row.created ?? row.sourceId.slice(0, 8)}`;

    const annBlocks = row.annotationTexts.map(a => `### Annotation (${a.type ?? 'unknown'})\n\n${a.text}`);
    const bodyParts = [
        formatProvenance({
            sourceUrl: ctx.sourceUrl,
            sourceMaterialType: row.sourceType,
            sourceSummaryId: row.sourceId,
            annotationIds: row.annotationIds,
            sourceIds: [row.sourceId],
            originalCreated: row.created
        }),
        '',
        '## Content',
        '',
        ...annBlocks
    ];
    if (row.relatedEventIds.length) {
        bodyParts.push('', '## Related event ids', '', row.relatedEventIds.map(id => `- \`${id}\``).join('\n'));
    }
    if (row.relatedSourceIds.length) {
        bodyParts.push('', '## Related source ids', '', row.relatedSourceIds.map(id => `- \`${id}\``).join('\n'));
    }

    const summary = bodyParts.join('\n');
    const urls = harvestUrls(summary);
    const files = harvestFilePaths(summary);

    const args: CreatePiecesMemoryArgs = {
        summary_description: title.slice(0, 512),
        summary,
        connected_client: 'pieces-migrate'
    };
    if (ctx.projectPath) args.project = ctx.projectPath;
    if (urls.length) args.externalLinks = urls;
    if (files.length) args.files = files;
    return args;
}

export function eventRowToMemory(row: EventExportRow, ctx: { sourceUrl: string; projectPath?: string }): CreatePiecesMemoryArgs {
    const title = row.title?.trim() || `Workstream event · ${row.created ?? row.sourceId.slice(0, 8)}`;
    const summary = [
        formatProvenance({
            sourceUrl: ctx.sourceUrl,
            sourceMaterialType: row.sourceType,
            sourceIds: [row.sourceId],
            originalCreated: row.created
        }),
        '',
        '## Event',
        '',
        row.body
    ].join('\n');

    const args: CreatePiecesMemoryArgs = {
        summary_description: title.slice(0, 512),
        summary,
        connected_client: 'pieces-migrate'
    };
    if (ctx.projectPath) args.project = ctx.projectPath;
    const urls = harvestUrls(summary);
    if (urls.length) args.externalLinks = urls;
    return args;
}

export function annotationRowToMemory(
    row: AnnotationExportRow,
    ctx: { sourceUrl: string; projectPath?: string }
): CreatePiecesMemoryArgs {
    const title = `Annotation (${row.annotationType ?? 'unknown'}) · ${row.created ?? row.sourceId.slice(0, 8)}`;
    const summary = [
        formatProvenance({
            sourceUrl: ctx.sourceUrl,
            sourceMaterialType: row.sourceType,
            sourceIds: [row.sourceId],
            originalCreated: row.created
        }),
        '',
        '## Annotation',
        '',
        row.text
    ].join('\n');

    const args: CreatePiecesMemoryArgs = {
        summary_description: title.slice(0, 512),
        summary,
        connected_client: 'pieces-migrate'
    };
    if (ctx.projectPath) args.project = ctx.projectPath;
    return args;
}

export function contentHashForDedupe(parts: {
    markdown: string;
    created?: string;
    sourceIds: string[];
}): string {
    const canonical = [parts.markdown.trim(), parts.created ?? '', ...parts.sourceIds.sort()].join('\n');
    return sha256Prefixed(canonical);
}
