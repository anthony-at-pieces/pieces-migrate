import { createHash } from 'node:crypto';

export function sha256Hex(input: string): string {
    return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function sha256Prefixed(input: string): string {
    return `sha256:${sha256Hex(input)}`;
}
