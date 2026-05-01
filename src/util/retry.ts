export interface RetryOptions {
    maxAttempts: number;
    initialDelayMs: number;
    maxDelayMs: number;
    factor: number;
    /** Return true to retry */
    isRetryable: (err: unknown) => boolean;
}

const defaultRetry: RetryOptions = {
    maxAttempts: 3,
    initialDelayMs: 500,
    maxDelayMs: 8000,
    factor: 2,
    isRetryable: err => {
        const msg = String(err instanceof Error ? err.message : err);
        const code = (err as { code?: string })?.code;
        if (code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ENOTFOUND') return true;
        if (/5\d\d/.test(msg)) return true;
        if (/timeout/i.test(msg)) return true;
        if (/fetch failed/i.test(msg)) return true;
        return false;
    }
};

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export async function withRetry<T>(fn: () => Promise<T>, opts: Partial<RetryOptions> = {}): Promise<T> {
    const o = { ...defaultRetry, ...opts };
    let delay = o.initialDelayMs;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= o.maxAttempts; attempt++) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            if (attempt === o.maxAttempts || !o.isRetryable(err)) {
                throw err;
            }
            await sleep(Math.min(delay, o.maxDelayMs));
            delay = Math.min(delay * o.factor, o.maxDelayMs);
        }
    }
    throw lastErr;
}
