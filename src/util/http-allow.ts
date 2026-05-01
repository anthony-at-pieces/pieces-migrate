import net from 'node:net';

function isPrivateIPv4(host: string): boolean {
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
    if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 127) return true;
    return false;
}

/** localhost or loopback / RFC1918 — allowed http without --allow-http */
export function isHttpImplicitlyAllowed(hostname: string): boolean {
    const h = hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
    if (net.isIP(h) && isPrivateIPv4(h)) return true;
    return false;
}

export function assertHttpAllowed(url: URL, allowHttp: boolean): void {
    if (url.protocol !== 'http:') return;
    if (allowHttp) return;
    if (isHttpImplicitlyAllowed(url.hostname)) return;
    throw new Error(
        `Refusing plain HTTP to ${url.hostname}. Use HTTPS, a localhost/private URL, or pass --allow-http explicitly.`
    );
}
