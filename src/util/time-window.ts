import { DateTime } from 'luxon';

export type RelativePeriod = 'week' | 'month' | '7d' | '30d';

export interface ResolvedWindow {
    from: string;
    to: string;
}

export function resolveTimeWindow(options: {
    from?: string;
    to?: string;
    last?: RelativePeriod;
    timezone?: string;
}): ResolvedWindow {
    const zone = options.timezone ?? 'UTC';
    const now = DateTime.now().setZone(zone);
    if (options.last) {
        let start: DateTime;
        switch (options.last) {
            case 'week':
            case '7d':
                start = now.minus({ days: 7 });
                break;
            case 'month':
            case '30d':
                start = now.minus({ days: 30 });
                break;
            default: {
                const _exhaustive: never = options.last;
                throw new Error(`Unsupported relative window: ${_exhaustive}`);
            }
        }
        return {
            from: start.toUTC().toISO()!,
            to: now.toUTC().toISO()!
        };
    }
    if (!options.from || !options.to) {
        throw new Error('Provide both --from and --to, or use --last <period>.');
    }
    const fromDt = DateTime.fromISO(options.from, { setZone: true });
    const toDt = DateTime.fromISO(options.to, { setZone: true });
    if (!fromDt.isValid || !toDt.isValid) {
        throw new Error('Invalid --from / --to ISO timestamps.');
    }
    if (fromDt > toDt) {
        throw new Error('--from must be before or equal to --to.');
    }
    return {
        from: fromDt.toUTC().toISO()!,
        to: toDt.toUTC().toISO()!
    };
}
