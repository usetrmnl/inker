import { isIP } from 'net';
import type { NextFunction, Request, Response } from 'express';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * Which websites may talk to Inker from a browser.
 *
 * By default only Inker's own pages: a request whose Origin names the same
 * host the request was sent to. Browsers send Origin on every cross-site
 * request and on same-site POST, PUT, PATCH and DELETE; devices and scripts
 * send none, and are not affected.
 *
 * CORS_ORIGINS adds sites by hand (comma-separated). `*` allows every site,
 * which lets any page the owner opens use Inker through their browser.
 */

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function parseCorsOrigins(value: string | undefined): '*' | string[] {
  const trimmed = (value ?? '').trim();
  if (trimmed === '*') return '*';
  return trimmed
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
}

/** The host the request was sent to, as the browser saw it. */
function requestHosts(req: Request): string[] {
  const hosts = [req.headers.host];
  // A reverse proxy that rewrites Host usually passes the original on.
  const forwarded = req.headers['x-forwarded-host'];
  hosts.push(...(Array.isArray(forwarded) ? forwarded : [forwarded]).flatMap((h) => h?.split(',') ?? []));
  return hosts.filter((h): h is string => !!h).map((h) => h.trim().toLowerCase());
}

export function isOriginAllowed(req: Request, allowed: '*' | string[]): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (allowed === '*') return true;
  if (allowed.includes(origin.replace(/\/+$/, '').toLowerCase())) return true;

  let host: string;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false; // includes Origin: null
  }
  return requestHosts(req).some((h) => withoutDefaultPort(h) === withoutDefaultPort(host));
}

/** "inker.local:80" and "inker.local" are the same host; so are :443 and none. */
function withoutDefaultPort(host: string): string {
  return host.replace(/:(80|443)$/, '');
}

/** CORS headers only for allowed origins; other sites cannot read the replies. */
export function corsOptions(allowed: '*' | string[]): (req: Request, cb: (err: Error | null, options: CorsOptions) => void) => void {
  return (req, cb) => {
    const ok = isOriginAllowed(req, allowed);
    cb(null, { origin: ok, credentials: ok && allowed !== '*' });
  };
}

// --- Host names ---------------------------------------------------------------
//
// DNS rebinding: a website points its own name at Inker's address, and the
// browser then treats Inker as part of that site, so the origin check above
// passes. The Host header still carries the site's name, and a page cannot
// change it. So Inker answers only the names a home network uses, plus the
// ones named in ALLOWED_HOSTS and the host of API_URL.

const LOCAL_SUFFIXES = ['.local', '.lan', '.home', '.home.arpa', '.internal', '.localdomain', '.localhost'];

/**
 * Paths devices and other services call: they keep working under any name,
 * for example a TRMNL that reaches Inker through a domain name. None of them
 * gives anything away without a device key, a signed URL or a session.
 */
const DEVICE_PATHS =
  /^\/(health|ready|api\/(display|setup|log)\/?$|api\/device-images\/|api\/plugins\/instances\/\d+\/render|api\/plugins\/webhooks\/|api\/plugins\/oauth\/callback|uploads\/|assets\/)/;

/** ALLOWED_HOSTS: names, `.example.com` for a name and all below it, `*` for any. */
export function parseAllowedHosts(value: string | undefined, apiUrl?: string): '*' | string[] {
  const trimmed = (value ?? '').trim();
  if (trimmed === '*') return '*';
  const hosts = trimmed
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  try {
    if (apiUrl) hosts.push(new URL(apiUrl).hostname.toLowerCase());
  } catch {
    // An API_URL that is not a URL adds nothing.
  }
  return hosts;
}

/** The name in a Host header, without port and IPv6 brackets. */
function hostName(host: string): string {
  const h = host.trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined);
  return h.replace(/:\d+$/, '').replace(/\.$/, '');
}

export function isHostAllowed(host: string | undefined, allowed: '*' | string[]): boolean {
  if (allowed === '*') return true;
  if (!host) return true; // HTTP/1.0 clients; browsers always send Host
  const name = hostName(host);
  if (!name) return false;
  if (isIP(name)) return true;
  if (name === 'localhost' || !name.includes('.')) return true;
  if (LOCAL_SUFFIXES.some((suffix) => name.endsWith(suffix))) return true;
  return allowed.some((entry) => (entry.startsWith('.') ? name.endsWith(entry) || name === entry.slice(1) : name === entry));
}

/** Refuses requests for a name Inker does not know, except on device paths. */
export function refuseUnknownHosts(allowed: '*' | string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (allowed === '*' || DEVICE_PATHS.test(req.path)) return next();
    const forwarded = req.headers['x-forwarded-host'];
    const names = [req.headers.host, ...(Array.isArray(forwarded) ? forwarded : [forwarded]).flatMap((h) => h?.split(',') ?? [])];
    const unknown = names.find((h) => h !== undefined && !isHostAllowed(h, allowed));
    if (unknown !== undefined) {
      const name = hostName(unknown);
      res.status(403).json({
        statusCode: 403,
        message: `Inker does not answer the name "${name}". If it is yours, add it to ALLOWED_HOSTS.`,
      });
      return;
    }
    next();
  };
}

/**
 * Refuses changes sent by another website. CORS only stops a site from reading
 * the reply; a plain form POST would still be carried out without this.
 */
export function refuseForeignChanges(allowed: '*' | string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (UNSAFE_METHODS.has(req.method) && !isOriginAllowed(req, allowed)) {
      res.status(403).json({ statusCode: 403, message: 'Requests from other websites are not allowed' });
      return;
    }
    next();
  };
}
