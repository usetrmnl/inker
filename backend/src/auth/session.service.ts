import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { randomBytes } from 'crypto';

interface Session {
  userId: number;
  createdAt: Date;
}

/**
 * Sign-in sessions, kept in memory: a restart signs everyone out.
 * A session is a random token the web app sends as a Bearer header.
 */
@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
  private sessions = new Map<string, Session>();
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  // Cleanup interval: 1 hour
  private static readonly CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
  // Session max age: 30 days
  private static readonly SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

  onModuleInit() {
    this.cleanupInterval = setInterval(() => this.cleanupExpiredSessions(), SessionService.CLEANUP_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /** A new session for this account. */
  generateSessionToken(userId: number): string {
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, { userId, createdAt: new Date() });
    return token;
  }

  /** The account a valid session belongs to, or undefined. */
  getSessionUserId(token: string): number | undefined {
    const session = this.sessions.get(token);
    if (!session) return undefined;
    if (session.createdAt.getTime() < Date.now() - SessionService.SESSION_MAX_AGE_MS) {
      this.sessions.delete(token);
      return undefined;
    }
    return session.userId;
  }

  /** Validate session token (also checks expiry on every request) */
  validateSession(token: string): boolean {
    return this.getSessionUserId(token) !== undefined;
  }

  /** Invalidate session token (logout) */
  invalidateSession(token: string): void {
    this.sessions.delete(token);
  }

  /** Signs an account out everywhere, except the session given (after a password change). */
  invalidateUserSessions(userId: number, except?: string): void {
    for (const [token, session] of this.sessions.entries()) {
      if (session.userId === userId && token !== except) this.sessions.delete(token);
    }
  }

  /** Removes sessions older than 30 days. */
  cleanupExpiredSessions(): void {
    const cutoff = new Date(Date.now() - SessionService.SESSION_MAX_AGE_MS);
    for (const [token, session] of this.sessions.entries()) {
      if (session.createdAt < cutoff) this.sessions.delete(token);
    }
  }
}
