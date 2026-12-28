const SESSION_KEY = 'inker_session';

/**
 * Adds the session to an image URL. Rendered images (plugins, designs, a
 * device's current screen) need a sign-in, and an <img> cannot send the
 * Authorization header, so the session goes in ?token= instead.
 */
export function withSession(url: string): string {
  const token = localStorage.getItem(SESSION_KEY);
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
