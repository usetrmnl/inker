/**
 * URL Safety Utility
 * Shared SSRF validation for any HTTP fetch in the application.
 * Prevents requests to internal services, private IPs, and non-HTTP protocols.
 */
import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import { promisify } from 'util';
import axios from 'axios';

const dnsResolve4 = promisify(dns.resolve4);
const dnsResolve6 = promisify(dns.resolve6);

/** Hostnames that must never be accessed by user-initiated fetches */
const BLOCKED_HOSTNAMES = [
  'localhost',
  'inker-backend',
  'inker-frontend',
  'inker-redis',
  'host.docker.internal',
  'metadata.google.internal',
];

/**
 * Check whether an IP address belongs to a private/reserved range.
 */
export function isPrivateIp(ip: string): boolean {
  // Handle IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1)
  const ipv4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (ipv4Mapped) return isPrivateIp(ipv4Mapped[1]);

  // IPv4 private ranges
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts.every((p) => !isNaN(p))) {
    const [a, b] = parts;
    return (
      a === 127 ||                          // 127.0.0.0/8 (loopback)
      a === 10 ||                            // 10.0.0.0/8
      (a === 172 && b >= 16 && b <= 31) ||   // 172.16.0.0/12
      (a === 192 && b === 168) ||            // 192.168.0.0/16
      (a === 169 && b === 254) ||            // 169.254.0.0/16 (link-local / cloud metadata)
      a === 0                                // 0.0.0.0/8
    );
  }

  // IPv6 private/reserved ranges
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true;
  if (/^f[cd]/.test(normalized)) return true;   // fc00::/7 (Unique Local Addresses)
  if (/^fe[89ab]/.test(normalized)) return true; // fe80::/10 (Link-Local)

  return false;
}

/**
 * Addresses that are never fetched, even with "Allow local network addresses"
 * on: the container itself (loopback: that is Inker, never your Grafana) and
 * the cloud metadata service.
 */
export function isAlwaysBlockedIp(ip: string): boolean {
  const ipv4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (ipv4Mapped) return isAlwaysBlockedIp(ipv4Mapped[1]);
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts.every((p) => !isNaN(p))) {
    return parts[0] === 127 || parts[0] === 0 || ip === '169.254.169.254';
  }
  const normalized = ip.toLowerCase();
  return normalized === '::1' || normalized === '0:0:0:0:0:0:0:1' || normalized === '::' || normalized === 'fd00:ec2::254';
}

/** Is this address refused under these options? */
function isRefusedIp(ip: string, options?: UrlSafetyOptions): boolean {
  return options?.allowLocalNetwork ? isAlwaysBlockedIp(ip) : isPrivateIp(ip);
}

const LOCAL_HINT = ' To allow addresses on your network, turn on "Allow local network addresses" in Settings.';

/**
 * Validate a URL for safe external fetching.
 * Throws an Error if the URL is unsafe (private IP, blocked hostname, bad protocol).
 */
export interface UrlSafetyOptions {
  allowLocalNetwork?: boolean;
}

export async function validateUrlSafety(url: string, options?: UrlSafetyOptions): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid URL format');
  }

  // Only allow http/https
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are allowed');
  }

  // new URL() keeps IPv6 literals in brackets
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  // Always block internal service hostnames regardless of settings
  if (BLOCKED_HOSTNAMES.includes(hostname)) {
    throw new Error('URLs pointing to internal services are not allowed');
  }

  if (isAlwaysBlockedIp(hostname)) {
    throw new Error('URLs pointing to Inker itself or to the cloud metadata service are not allowed');
  }
  if (isRefusedIp(hostname, options)) {
    throw new Error('URLs pointing to private IP addresses are not allowed.' + LOCAL_HINT);
  }

  // Resolve DNS and check resolved IPs
  try {
    const [ipv4Addresses, ipv6Addresses] = await Promise.all([
      dnsResolve4(hostname).catch(() => [] as string[]),
      dnsResolve6(hostname).catch(() => [] as string[]),
    ]);
    for (const addr of [...ipv4Addresses, ...ipv6Addresses]) {
      if (isAlwaysBlockedIp(addr)) {
        throw new Error('URL resolves to Inker itself or to the cloud metadata service');
      }
      if (isRefusedIp(addr, options)) {
        throw new Error('URL resolves to a private IP address.' + LOCAL_HINT);
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('private IP') || err.message.includes('Inker itself'))) {
      throw err;
    }
    // Other DNS errors (e.g., ENOTFOUND) are fine — the fetch will handle them
  }
}

/**
 * The address lookup for the safe agents: it checks the address again at
 * connect time, so a name that changes its address after validateUrlSafety
 * (DNS rebinding) is still refused.
 */
function safeLookup(options?: UrlSafetyOptions) {
  const refuse = (addr: string) =>
    Object.assign(new Error(`DNS resolved to a refused address: ${addr}`), { code: 'ECONNREFUSED' });
  return (hostname: string, lookupOptions: dns.LookupOptions, callback: (...args: any[]) => void) => {
    // Callers may ask for one address, or for a list ({ all: true }, as newer Node and Bun do).
    const answer = (address: string, family: number) =>
      lookupOptions?.all ? callback(null, [{ address, family }]) : callback(null, address, family);
    dns.resolve4(hostname, (err, addresses) => {
      if (err) {
        // Fall back to dns.lookup for non-A-record hostnames (and /etc/hosts names)
        dns.lookup(hostname, { family: 4 }, (lookupErr, addr, fam) => {
          if (lookupErr) return callback(lookupErr);
          if (isRefusedIp(addr, options)) return callback(refuse(addr));
          answer(addr, fam);
        });
        return;
      }
      const addr = addresses[0];
      if (isRefusedIp(addr, options)) return callback(refuse(addr));
      answer(addr, 4);
    });
  };
}

/**
 * Create an http.Agent that validates DNS resolution against refused addresses.
 * This prevents DNS rebinding attacks (TOCTOU between validateUrlSafety and actual fetch).
 */
export function createSafeHttpAgent(options?: UrlSafetyOptions): http.Agent {
  return new http.Agent({ lookup: safeLookup(options) } as any);
}

/**
 * Create an https.Agent that validates DNS resolution against refused addresses.
 */
export function createSafeHttpsAgent(options?: UrlSafetyOptions): https.Agent {
  return new https.Agent({ lookup: safeLookup(options) } as any);
}

/** Throws for a redirect target that is a blocked name or a refused raw IP. */
export function assertRedirectAllowed(hostname: string | undefined, safety?: UrlSafetyOptions): void {
  if (!hostname) return;
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTNAMES.includes(host)) throw new Error('Redirect to an internal service is not allowed');
  if (isAlwaysBlockedIp(host)) throw new Error('Redirect to Inker itself or to the cloud metadata service is not allowed');
  if (isRefusedIp(host, safety)) throw new Error('Redirect to a private IP address is not allowed.' + LOCAL_HINT);
}

export interface SafeRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  data?: unknown;
  timeoutMs?: number;
  maxBytes?: number;
  responseType?: 'json' | 'text' | 'arraybuffer';
}

/**
 * An HTTP request with the same checks data sources use: the URL is
 * validated first, and the request goes through the safe agents, so every
 * address it connects to, redirects included, is checked again.
 * Answers with any status; the caller decides what is an error.
 */
export async function safeRequest<T = any>(
  url: string,
  options: SafeRequestOptions,
  safety: UrlSafetyOptions,
): Promise<{ status: number; statusText: string; data: T }> {
  await validateUrlSafety(url, safety);
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  const response = await axios({
    url,
    method: (options.method ?? 'GET') as any,
    headers: options.headers,
    data: options.data,
    timeout: options.timeoutMs ?? 15000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    responseType: options.responseType ?? 'json',
    httpAgent: createSafeHttpAgent(safety),
    httpsAgent: createSafeHttpsAgent(safety),
    // Redirects: the agents check the address of a name when connecting, but
    // Node skips that lookup for a raw IP, and names are not checked at all.
    beforeRedirect: (redirect: { hostname?: string }) => assertRedirectAllowed(redirect.hostname, safety),
    validateStatus: () => true,
  });
  return { status: response.status, statusText: response.statusText, data: response.data };
}

/** The part of a Puppeteer page that gotoSafely needs. */
interface GuardablePage {
  setRequestInterception(value: boolean): Promise<void>;
  on(event: 'request', handler: (request: any) => void): unknown;
  goto(url: string, options?: any): Promise<unknown>;
}

/**
 * Opens a URL in Inker's browser with the same checks: the URL is validated
 * first, and every request the page then makes (frames, scripts, images,
 * redirects) is checked too, and refused when it points somewhere refused.
 * The browser resolves names itself, so the check runs per address the
 * page asks for, not at connect time.
 */
export async function gotoSafely(page: GuardablePage, url: string, safety: UrlSafetyOptions, gotoOptions?: any) {
  await validateUrlSafety(url, safety);
  const verdicts = new Map<string, Promise<boolean>>();
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const target: string = request.url();
    if (target.startsWith('data:') || target.startsWith('blob:') || target === 'about:blank') {
      request.continue();
      return;
    }
    let origin: string;
    try {
      origin = new URL(target).origin;
    } catch {
      request.abort('blockedbyclient');
      return;
    }
    if (!verdicts.has(origin)) {
      verdicts.set(origin, validateUrlSafety(target, safety).then(() => true, () => false));
    }
    verdicts.get(origin)!.then(
      (ok) => (ok ? request.continue() : request.abort('blockedbyclient')),
      () => request.abort('blockedbyclient'),
    ).catch(() => {
      // The page may be closed already
    });
  });
  return page.goto(url, gotoOptions);
}
