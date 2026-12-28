import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/**
 * Signed image URLs, for clients that cannot send a sign-in header: TRMNL
 * devices fetch image_url with a plain GET. Inker hands out the URL with
 * exp (unix seconds) and sig; the URL then works until exp, for that path only.
 *
 * The key is made fresh at every start. A device asks /api/display for a new
 * URL on every wake-up, so a URL from before a restart is never needed.
 */
const KEY = randomBytes(32);

/** A day: longer than any refresh rate, so a device never holds an expired URL. */
export const SIGNED_URL_TTL_SECONDS = 24 * 60 * 60;

function signature(path: string, exp: number): string {
  // From /api/ on: a reverse proxy may serve Inker under a sub-path such as
  // /inker/api/..., and passes it on without the prefix.
  const from = path.indexOf('/api/');
  const canonical = from >= 0 ? path.slice(from) : path;
  return createHmac('sha256', KEY).update(`${canonical}\n${exp}`).digest('base64url');
}

/** Adds exp and sig to a URL (absolute, or a path starting with /). */
export function signUrl(url: string, ttlSeconds = SIGNED_URL_TTL_SECONDS, now = Date.now()): string {
  const parsed = new URL(url, 'http://inker.invalid');
  const exp = Math.floor(now / 1000) + ttlSeconds;
  parsed.searchParams.set('exp', String(exp));
  parsed.searchParams.set('sig', signature(parsed.pathname, exp));
  return url.startsWith('/') ? parsed.pathname + parsed.search : parsed.toString();
}

/** True when sig is Inker's signature of this path and exp has not passed. */
export function verifySignedPath(path: string, exp: unknown, sig: unknown, now = Date.now()): boolean {
  if (typeof exp !== 'string' || typeof sig !== 'string' || !/^\d{1,12}$/.test(exp)) return false;
  const expires = Number(exp);
  if (expires * 1000 < now) return false;
  const expected = Buffer.from(signature(path, expires));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
