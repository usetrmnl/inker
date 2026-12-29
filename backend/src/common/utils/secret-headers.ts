/**
 * HTTP headers Inker sends for you (data sources, plugins) often carry API
 * keys. API responses show them masked; when a masked value comes back
 * unchanged on save, the stored value is kept.
 */
export const HEADER_MASK = '••••••••';

const SENSITIVE = ['auth', 'key', 'token', 'bearer', 'secret', 'cookie', 'password', 'session', 'signature'];

export function isSensitiveHeader(name: string): boolean {
  const lower = name.toLowerCase();
  return SENSITIVE.some((s) => lower.includes(s));
}

/**
 * Masks the values of sensitive headers, keeping their first 4 characters.
 * A value that is only a template ("Bearer {{api_key}}") is no secret itself
 * and stays readable.
 */
export function maskHeaders(headers: Record<string, string> | null | undefined): Record<string, string> | null {
  if (!headers || typeof headers !== 'object') return null;
  const masked = { ...headers };
  for (const [key, value] of Object.entries(masked)) {
    if (!isSensitiveHeader(key)) continue;
    if (typeof value === 'string' && value.includes('{{')) continue;
    masked[key] = typeof value === 'string' && value.length > 4 ? value.slice(0, 4) + HEADER_MASK : HEADER_MASK;
  }
  return masked;
}

/** Puts the stored value back wherever the submitted one is still masked. */
export function unmaskHeaders(
  submitted: Record<string, string> | null | undefined,
  existing: Record<string, string> | null | undefined,
): Record<string, string> | null {
  if (!submitted) return submitted ?? null;
  if (!existing) return submitted;
  const result = { ...submitted };
  for (const key of Object.keys(result)) {
    if (typeof result[key] === 'string' && result[key].includes(HEADER_MASK) && existing[key]) {
      result[key] = existing[key];
    }
  }
  return result;
}
