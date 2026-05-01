#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import { runMigration } from '../run/engine.js';
import type { RunCliOptions } from '../run/types.js';
import type { RelativePeriod } from '../util/time-window.js';
import { executeProbe } from './probe-exec.js';
import { executeListTools } from './list-tools-exec.js';
import { VERSION } from '../version.js';
import type { MigrationStats } from '../run/types.js';

function collectOpt(value: string, prev: string[] = []): string[] {
    prev.push(value);
    return prev;
}

function parseLast(value: string): RelativePeriod {
    const v = value.trim().toLowerCase();
    const map: Record<string, RelativePeriod> = {
        week: 'week',
        '7d': '7d',
        month: 'month',
        '30d': '30d'
    };
    const hit = map[v];
    if (!hit) {
        throw new Error(`Invalid --last value "${value}". Use week, month, 7d, or 30d.`);
    }
    return hit;
}

function optsFromRunCmd(cmd: Command, overrides: Partial<RunCliOptions> = {}): RunCliOptions {
    const o = cmd.opts() as Record<string, unknown>;
    const lastRaw = o.last as string | undefined;
    const last = lastRaw !== undefined ? parseLast(lastRaw) : undefined;

    return {
        sourceUrl: (o.sourceUrl as string) ?? '',
        targetUrl: (o.targetUrl as string) ?? '',
        mode: (o.mode as RunCliOptions['mode']) ?? 'summaries',
        from: o.from as string | undefined,
        to: o.to as string | undefined,
        last,
        timezone: o.timezone as string | undefined,
        annotationType: o.annotationType as string | undefined,
        limit: o.limit !== undefined ? Number(o.limit) : undefined,
        batchSize: o.batchSize !== undefined ? Number(o.batchSize) : 25,
        dryRun: Boolean(o.dryRun),
        resumePath: o.resume as string | undefined,
        dedupe: (o.dedupe as RunCliOptions['dedupe']) ?? 'source-id',
        skipExisting: Boolean(o.skipExisting),
        overwritePolicy: (o.overwritePolicy as RunCliOptions['overwritePolicy']) ?? 'skip',
        outManifest: o.outManifest as string | undefined,
        outReport: o.outReport as string | undefined,
        format: (o.format as RunCliOptions['format']) ?? 'text',
        sourceHeaders: (o.sourceHeader as string[] | undefined) ?? [],
        targetHeaders: (o.targetHeader as string[] | undefined) ?? [],
        timeout: o.timeout !== undefined ? Number(o.timeout) : 120,
        allowHttp: Boolean(o.allowHttp),
        projectPath: o.projectPath as string | undefined,
        debug: Boolean(o.debug),
        verbose: Boolean(o.verbose),
        ...overrides
    };
}

function attachRunOptions(cmd: Command): Command {
    return cmd
        .requiredOption('--source-url <url>', 'Full source MCP URL')
        .requiredOption('--target-url <url>', 'Full target MCP URL')
        .option('--mode <mode>', 'summaries | events | annotations', 'summaries')
        .option('--from <iso>', 'Window start (ISO-8601)')
        .option('--to <iso>', 'Window end (ISO-8601)')
        .option('--last <period>', 'Relative window: week, month, 7d, 30d')
        .option('--timezone <iana>', 'Timezone for relative windows', 'UTC')
        .option('--annotation-type <type>', 'Filter annotations mode')
        .option('--limit <n>', 'Max items to process', v => Number(v))
        .option('--batch-size <n>', 'Batch size for snapshot tools', v => Number(v), 25)
        .option('--dry-run', 'Plan only; no writes', false)
        .option('--resume <manifest.json>', 'Resume from manifest (URLs/mode/window from file)')
        .option('--dedupe <mode>', 'off | source-id | content-hash', 'source-id')
        .option('--skip-existing', 'Skip items already marked complete in manifest', false)
        .option('--overwrite-policy <p>', 'skip | append-note | rewrite', 'skip')
        .option('--out-manifest <path>', 'Write deterministic manifest JSON')
        .option('--out-report <path>', 'Write JSON report')
        .option('--format <fmt>', 'text | json', 'text')
        .option('--source-header <line>', 'Extra source header (repeatable)', collectOpt, [])
        .option('--target-header <line>', 'Extra target header (repeatable)', collectOpt, [])
        .option('--timeout <seconds>', 'HTTP timeout', v => Number(v), 120)
        .option('--allow-http', 'Allow plain HTTP to non-private hosts', false)
        .option('--project-path <path>', 'Optional absolute project path for create_pieces_memory')
        .option('--verbose', 'More logging', false)
        .option('--debug', 'Log full migrated content (no redaction)', false);
}

async function emitRunOutcome(opts: RunCliOptions, manifest: unknown, stats: MigrationStats): Promise<void> {
    if (opts.outReport) {
        const { writeFile } = await import('node:fs/promises');
        await writeFile(opts.outReport, JSON.stringify({ manifest, stats, migratorVersion: VERSION }, null, 2), 'utf8');
    }
    if (opts.format === 'json') {
        console.log(JSON.stringify({ manifest, stats, migratorVersion: VERSION }, null, 2));
    } else {
        console.error(
            [
                `Scanned: ${stats.scanned}`,
                `Transformed: ${stats.transformed}`,
                `Written: ${stats.written}`,
                `Skipped (duplicate): ${stats.skippedDuplicate}`,
                `Failures: ${stats.failed}`,
                `Elapsed: ${stats.elapsedMs} ms`
            ].join('\n')
        );
    }
    if (opts.format !== 'json') {
        if (stats.failed > 0) {
            console.error(chalk.red('Finished with errors.'));
        } else {
            console.error(chalk.green('Done.'));
        }
    }
    if (stats.failed > 0) process.exitCode = 1;
}

async function main(): Promise<void> {
    const program = new Command();
    program.name('pieces-migrate').description('Export and replay Pieces memories between MCP endpoints.').version(VERSION);

    attachRunOptions(program.command('run')).action(async function (this: Command) {
        const opts = optsFromRunCmd(this);
        if (!opts.resumePath && !opts.last && (!opts.from || !opts.to)) {
            throw new Error('Provide --from and --to, or --last <period>, or --resume with a manifest.');
        }
        const { manifest, stats } = await runMigration(opts);
        await emitRunOutcome(opts, manifest, stats);
    });

    attachRunOptions(program.command('plan'))
        .description('Dry-run migration (forces --dry-run)')
        .action(async function (this: Command) {
            const opts = optsFromRunCmd(this, { dryRun: true });
            if (!opts.resumePath && !opts.last && (!opts.from || !opts.to)) {
                throw new Error('Provide --from and --to, or --last <period>, or --resume with a manifest.');
            }
            const { manifest, stats } = await runMigration(opts);
            await emitRunOutcome(opts, manifest, stats);
        });

    program
        .command('probe')
        .description('Initialize MCP, list tools, and print capability classification')
        .requiredOption('--url <url>', 'Full MCP URL')
        .option('--format <fmt>', 'text | json', 'text')
        .option('--header <line>', 'Extra header (repeatable)', collectOpt, [])
        .option('--timeout <seconds>', 'HTTP timeout', v => Number(v), 120)
        .option('--allow-http', 'Allow plain HTTP to non-private hosts', false)
        .action(async function (this: Command) {
            const o = this.opts() as Record<string, unknown>;
            await executeProbe({
                url: o.url as string,
                headers: (o.header as string[]) ?? [],
                timeout: Number(o.timeout),
                allowHttp: Boolean(o.allowHttp),
                format: (o.format as 'text' | 'json') ?? 'text'
            });
        });

    program
        .command('list-tools')
        .description('List tool names exposed by an MCP endpoint')
        .requiredOption('--url <url>', 'Full MCP URL')
        .option('--format <fmt>', 'text | json', 'text')
        .option('--header <line>', 'Extra header (repeatable)', collectOpt, [])
        .option('--timeout <seconds>', 'HTTP timeout', v => Number(v), 120)
        .option('--allow-http', 'Allow plain HTTP to non-private hosts', false)
        .action(async function (this: Command) {
            const o = this.opts() as Record<string, unknown>;
            await executeListTools({
                url: o.url as string,
                headers: (o.header as string[]) ?? [],
                timeout: Number(o.timeout),
                allowHttp: Boolean(o.allowHttp),
                format: (o.format as 'text' | 'json') ?? 'text'
            });
        });

    program
        .command('resume')
        .description('Resume a partial migration using a manifest file')
        .requiredOption('--manifest <path>', 'Manifest JSON path')
        .option('--format <fmt>', 'text | json', 'text')
        .option('--source-header <line>', 'Extra source header (repeatable)', collectOpt, [])
        .option('--target-header <line>', 'Extra target header (repeatable)', collectOpt, [])
        .option('--timeout <seconds>', 'HTTP timeout', v => Number(v), 120)
        .option('--allow-http', 'Allow plain HTTP to non-private hosts', false)
        .option('--dry-run', 'Replay transforms without writes', false)
        .option('--out-manifest <path>', 'Override manifest output path')
        .option('--out-report <path>', 'Write JSON report')
        .option('--verbose', 'More logging', false)
        .option('--debug', 'Log full migrated content', false)
        .action(async function (this: Command) {
            const o = this.opts() as Record<string, unknown>;
            const { loadManifest } = await import('../manifest/store.js');
            const man = await loadManifest(o.manifest as string);
            const opts: RunCliOptions = {
                sourceUrl: man.sourceUrl,
                targetUrl: man.targetUrl,
                mode: man.mode,
                from: man.window.from,
                to: man.window.to,
                last: undefined,
                timezone: 'UTC',
                annotationType: undefined,
                limit: undefined,
                batchSize: 25,
                dryRun: Boolean(o.dryRun),
                resumePath: o.manifest as string,
                dedupe: man.dedupe ?? 'source-id',
                skipExisting: false,
                overwritePolicy: 'skip',
                outManifest: (o.outManifest as string | undefined) ?? (o.manifest as string),
                outReport: o.outReport as string | undefined,
                format: (o.format as 'text' | 'json') ?? 'text',
                sourceHeaders: (o.sourceHeader as string[]) ?? [],
                targetHeaders: (o.targetHeader as string[]) ?? [],
                timeout: Number(o.timeout),
                allowHttp: Boolean(o.allowHttp),
                projectPath: undefined,
                debug: Boolean(o.debug),
                verbose: Boolean(o.verbose)
            };
            const { manifest, stats } = await runMigration(opts);
            await emitRunOutcome(opts, manifest, stats);
        });

    await program.parseAsync(process.argv);
}

main().catch(err => {
    console.error(chalk.red(err instanceof Error ? err.message : String(err)));
    process.exitCode = 1;
});
