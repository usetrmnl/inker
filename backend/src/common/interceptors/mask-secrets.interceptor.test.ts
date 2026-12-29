import { describe, it, expect } from 'bun:test';
import { maskSecretFields } from './mask-secrets.interceptor';

describe('maskSecretFields', () => {
  it('masks plugin data headers at any depth, and nothing else', () => {
    const date = new Date('2026-12-29T12:00:00Z');
    const response = [
      {
        id: 1,
        dataHeaders: { 'X-Api-Key': 'PLUGIN-HEADER-222', Accept: 'application/json' },
        updatedAt: date,
        instances: [{ id: 3, plugin: { dataHeaders: { Authorization: 'Bearer abcdef' } } }],
      },
    ];
    expect(maskSecretFields(response)).toEqual([
      {
        id: 1,
        dataHeaders: { 'X-Api-Key': 'PLUG••••••••', Accept: 'application/json' },
        updatedAt: date,
        instances: [{ id: 3, plugin: { dataHeaders: { Authorization: 'Bear••••••••' } } }],
      },
    ]);
  });

  it('does not change the object it was given (services may still use it)', () => {
    const plugin = { dataHeaders: { 'X-Api-Key': 'PLUGIN-HEADER-222' } };
    maskSecretFields(plugin);
    expect(plugin.dataHeaders['X-Api-Key']).toBe('PLUGIN-HEADER-222');
  });

  it('leaves non-plain values alone', () => {
    const buffer = Buffer.from('png');
    expect(maskSecretFields(buffer)).toBe(buffer);
    expect(maskSecretFields('text')).toBe('text');
    expect(maskSecretFields(null)).toBeNull();
  });
});
