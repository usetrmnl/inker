import { describe, it, expect } from 'bun:test';
import { maskHeaders, unmaskHeaders } from './secret-headers';

// Moved here from data-sources.service.test.ts with the code.
describe('secret headers', () => {
  // ─── maskSensitiveHeaders ───────────────────────────────────────────

  describe('maskSensitiveHeaders()', () => {
    const mask = (h: Record<string, string> | null) =>
      maskHeaders(h);

    it('should return null for null input', () => {
      expect(mask(null)).toBeNull();
    });

    it('should mask Authorization header preserving first 4 chars', () => {
      const result = mask({ Authorization: 'Bearer my-secret-token' });
      expect(result!.Authorization).toBe('Bear••••••••');
    });

    it('should mask x-api-key header', () => {
      const result = mask({ 'X-Api-Key': 'abcdef123456' });
      expect(result!['X-Api-Key']).toBe('abcd••••••••');
    });

    it('should NOT mask non-sensitive headers', () => {
      const result = mask({ 'Content-Type': 'application/json' });
      expect(result!['Content-Type']).toBe('application/json');
    });

    it('should mask short values entirely', () => {
      const result = mask({ Authorization: 'abc' });
      expect(result!.Authorization).toBe('••••••••');
    });
  });

  // ─── unmaskedHeaders ──────────────────────────────────────────────────

  describe('unmaskedHeaders()', () => {
    const unmask = (
      submitted: Record<string, string> | null,
      existing: Record<string, string> | null,
    ) => unmaskHeaders(submitted, existing);

    it('should return null when submitted is null', () => {
      expect(unmask(null, { Authorization: 'real' })).toBeNull();
    });

    it('should return submitted as-is when existing is null', () => {
      const submitted = { Authorization: 'new-token' };
      expect(unmask(submitted, null)).toEqual(submitted);
    });

    it('should restore masked values from existing DB record', () => {
      const submitted = { Authorization: 'Bear••••••••' };
      const existing = { Authorization: 'Bearer my-secret-token' };
      const result = unmask(submitted, existing);
      expect(result!.Authorization).toBe('Bearer my-secret-token');
    });

    it('should keep user-changed values (no mask chars)', () => {
      const submitted = { Authorization: 'Bearer new-token' };
      const existing = { Authorization: 'Bearer old-token' };
      const result = unmask(submitted, existing);
      expect(result!.Authorization).toBe('Bearer new-token');
    });

    it('should handle mix of masked and unmasked headers', () => {
      const submitted = {
        Authorization: 'Bear••••••••',
        'Content-Type': 'application/json',
        'X-Api-Key': 'abcd••••••••',
      };
      const existing = {
        Authorization: 'Bearer secret123',
        'Content-Type': 'text/plain',
        'X-Api-Key': 'abcdef789',
      };
      const result = unmask(submitted, existing);
      expect(result!.Authorization).toBe('Bearer secret123');
      expect(result!['Content-Type']).toBe('application/json');
      expect(result!['X-Api-Key']).toBe('abcdef789');
    });

    it('should handle new headers not present in existing', () => {
      const submitted = { Authorization: 'Bear••••••••', 'X-New': 'value' };
      const existing = { Authorization: 'Bearer secret' };
      const result = unmask(submitted, existing);
      expect(result!.Authorization).toBe('Bearer secret');
      expect(result!['X-New']).toBe('value');
    });
  });


  describe('maskHeaders(), more', () => {
    it('masks any header whose name says it is a secret', () => {
      const result = maskHeaders({ Cookie: 'session=abcdef', 'X-Auth-Token': 'abcdef', 'X-Signature': 'abcdef', Accept: 'text/html' });
      expect(result).toEqual({ Cookie: 'sess••••••••', 'X-Auth-Token': 'abcd••••••••', 'X-Signature': 'abcd••••••••', Accept: 'text/html' });
    });

    it('leaves a template readable: it holds no secret itself', () => {
      expect(maskHeaders({ Authorization: 'Bearer {{api_key}}' })).toEqual({ Authorization: 'Bearer {{api_key}}' });
    });
  });
});
