import { describe, it, expect, beforeEach } from 'bun:test';
import { SessionService } from './session.service';

describe('SessionService', () => {
  let service: SessionService;

  beforeEach(() => {
    service = new SessionService();
  });

  describe('generateSessionToken', () => {
    it('should return a 64-character hex string', () => {
      const token = service.generateSessionToken(1);
      expect(token).toHaveLength(64);
      expect(token).toMatch(/^[a-f0-9]+$/);
    });

    it('should generate unique tokens', () => {
      expect(service.generateSessionToken(1)).not.toBe(service.generateSessionToken(1));
    });
  });

  describe('validateSession', () => {
    it('should return true for a generated token, and know its account', () => {
      const token = service.generateSessionToken(7);
      expect(service.validateSession(token)).toBe(true);
      expect(service.getSessionUserId(token)).toBe(7);
    });

    it('should return false for unknown token', () => {
      expect(service.validateSession('nonexistent')).toBe(false);
    });
  });

  describe('invalidateSession', () => {
    it('should remove the session', () => {
      const token = service.generateSessionToken(1);
      service.invalidateSession(token);
      expect(service.validateSession(token)).toBe(false);
    });
  });

  describe('invalidateUserSessions', () => {
    it('should sign the account out everywhere except the given session', () => {
      const keep = service.generateSessionToken(1);
      const other = service.generateSessionToken(1);
      const someoneElse = service.generateSessionToken(2);
      service.invalidateUserSessions(1, keep);
      expect(service.validateSession(keep)).toBe(true);
      expect(service.validateSession(other)).toBe(false);
      expect(service.validateSession(someoneElse)).toBe(true);
    });
  });

  describe('cleanupExpiredSessions', () => {
    it('should remove sessions older than 30 days', () => {
      const token = service.generateSessionToken(1);
      const sessions = (service as any).sessions as Map<string, { createdAt: Date }>;
      sessions.get(token)!.createdAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

      service.cleanupExpiredSessions();
      expect(service.validateSession(token)).toBe(false);
    });

    it('should keep sessions younger than 30 days', () => {
      const token = service.generateSessionToken(1);
      service.cleanupExpiredSessions();
      expect(service.validateSession(token)).toBe(true);
    });
  });
});
