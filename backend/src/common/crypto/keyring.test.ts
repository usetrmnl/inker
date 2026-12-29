import { describe, it, expect, afterAll } from 'bun:test';
import { createCipheriv, randomBytes, scryptSync } from 'crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { defaultKeyFile, Keyring } from './keyring';
import { sealWrite } from '../../prisma/secret-fields';

/** Exactly what 0.7.x EncryptionService stored: iv:tag:data with a scrypt key. */
function legacyEncrypt(secret: string, plaintext: string): string {
  const key = scryptSync(secret, 'inker-plugin-settings', 32);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return `${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

const dir = mkdtempSync(join(tmpdir(), 'inker-keyring-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('Keyring', () => {
  it('makes a key file at first start, readable by its owner only, and keeps using it', () => {
    const file = join(dir, 'a', '.inker-key');
    const first = new Keyring({ keyFile: file });
    expect(first.source).toBe('key file');
    expect(readFileSync(file, 'utf8').trim()).toMatch(/^[0-9a-f]{64}$/);
    expect(statSync(file).mode & 0o777).toBe(0o600);

    const again = new Keyring({ keyFile: file });
    expect(again.currentId).toBe(first.currentId);
    expect(again.decrypt(first.encrypt('token'))).toBe('token');
  });

  it('writes v2 values that name their key, and opens them', () => {
    const keyring = new Keyring({ keyFile: join(dir, 'b', '.inker-key') });
    const value = keyring.encrypt('ghp_secret');
    expect(value).toStartWith(`v2:${keyring.currentId}:`);
    expect(value).not.toContain('ghp_secret');
    expect(keyring.isCurrent(value)).toBe(true);
    expect(keyring.decrypt(value)).toBe('ghp_secret');
  });

  it('opens 0.7 values made with ADMIN_PIN, the default key or ENCRYPTION_KEY', () => {
    const keyring = new Keyring({ keyFile: join(dir, 'c', '.inker-key'), adminPin: '739182' });
    expect(keyring.decrypt(legacyEncrypt('739182', 'from the pin'))).toBe('from the pin');
    expect(keyring.decrypt(legacyEncrypt('inker-default-key', 'from the default'))).toBe('from the default');
    expect(keyring.isCurrent(legacyEncrypt('739182', 'x'))).toBe(false);

    const withKey = new Keyring({ encryptionKey: 'my long key' });
    expect(withKey.decrypt(legacyEncrypt('my long key', 'from the env key'))).toBe('from the env key');
  });

  it('does not open 0.7 values with the public PIN 1111 as a special key', () => {
    // 0.7 used the default key, not "1111", when the PIN was 1111.
    const keyring = new Keyring({ keyFile: join(dir, 'd', '.inker-key'), adminPin: '1111' });
    expect(() => keyring.decrypt(legacyEncrypt('1111', 'x'))).toThrow();
    expect(keyring.decrypt(legacyEncrypt('inker-default-key', 'y'))).toBe('y');
  });

  it('still opens key-file values after ENCRYPTION_KEY is set, and then writes with ENCRYPTION_KEY', () => {
    const file = join(dir, 'e', '.inker-key');
    const before = new Keyring({ keyFile: file });
    const value = before.encrypt('made with the key file');

    const after = new Keyring({ keyFile: file, encryptionKey: 'my long key' });
    expect(after.source).toBe('ENCRYPTION_KEY');
    expect(after.decrypt(value)).toBe('made with the key file');
    expect(after.isCurrent(value)).toBe(false);
    expect(after.isCurrent(after.encrypt('x'))).toBe(true);
  });

  it('refuses a value with a wrong key or a changed byte', () => {
    const one = new Keyring({ keyFile: join(dir, 'f', '.inker-key') });
    const other = new Keyring({ keyFile: join(dir, 'g', '.inker-key') });
    const value = one.encrypt('secret');
    expect(() => other.decrypt(value)).toThrow();
    const parts = value.split(':');
    parts[4] = Buffer.from('tampered').toString('base64');
    expect(() => one.decrypt(parts.join(':'))).toThrow();
  });

  it('does not make a key file when ENCRYPTION_KEY is set', () => {
    const file = join(dir, 'h', '.inker-key');
    new Keyring({ keyFile: file, encryptionKey: 'my long key' });
    expect(() => statSync(file)).toThrow();
  });

  it('refuses a broken key file instead of making a new key', () => {
    const file = join(dir, 'broken-key');
    writeFileSync(file, 'not a key');
    expect(() => new Keyring({ keyFile: file })).toThrow();
  });

  it('puts the key file next to the database', () => {
    expect(defaultKeyFile({ DATABASE_URL: 'file:/app/uploads/inker.db' } as any)).toBe('/app/uploads/.inker-key');
    expect(defaultKeyFile({ INKER_KEY_FILE: '/run/secrets/k', DATABASE_URL: 'file:/x/y.db' } as any)).toBe('/run/secrets/k');
  });
});

describe('sealing and opening', () => {
  const keyring = new Keyring({ keyFile: join(dir, 'seal', '.inker-key') });

  it('seals a JSON value and opens it at any depth of a result', () => {
    const sealed = keyring.sealJson({ Authorization: 'Bearer SECRET-ABC' }) as any;
    expect(Object.keys(sealed)).toEqual(['$enc']);
    expect(JSON.stringify(sealed)).not.toContain('SECRET-ABC');

    const result = [{ id: 1, dataSource: { headers: sealed, url: 'http://x' } }];
    expect(keyring.openDeep(result)).toEqual([{ id: 1, dataSource: { headers: { Authorization: 'Bearer SECRET-ABC' }, url: 'http://x' } }]);
  });

  it('seals a text value and opens it', () => {
    const sealed = keyring.sealString('ghp_123');
    expect(sealed).toStartWith('$enc:v2:');
    expect(keyring.openDeep({ value: sealed })).toEqual({ value: 'ghp_123' });
  });

  it('leaves everything else alone, Dates included', () => {
    const date = new Date();
    const value = { a: 'text', b: 3, c: null, d: date, e: ['$enc is just text'] };
    expect(keyring.openDeep(value)).toEqual({ a: 'text', b: 3, c: null, d: date, e: ['$enc is just text'] });
  });

  it('turns a value it cannot open into null and says so', () => {
    const foreign = new Keyring({ keyFile: join(dir, 'foreign', '.inker-key') });
    const errors: string[] = [];
    const result = keyring.openDeep({ headers: foreign.sealJson({ a: 'b' }) }, (e) => errors.push(e.message));
    expect(result).toEqual({ headers: null });
    expect(errors).toHaveLength(1);
  });
});

describe('sealWrite', () => {
  const keyring = new Keyring({ keyFile: join(dir, 'write', '.inker-key') });

  it('seals data source headers on create, update and upsert', () => {
    const create = { data: { name: 'x', headers: { 'X-Api-Key': 'SECRET-ONE' } } };
    sealWrite('DataSource', 'create', create, keyring);
    expect(JSON.stringify(create)).not.toContain('SECRET-ONE');

    const upsert = { where: { id: 1 }, create: { headers: { a: 'SECRET-TWO' } }, update: { headers: { a: 'SECRET-THREE' } } };
    sealWrite('DataSource', 'upsert', upsert, keyring);
    expect(JSON.stringify(upsert)).not.toMatch(/SECRET-TWO|SECRET-THREE/);
  });

  it('seals plugin data headers', () => {
    const update = { where: { id: 1 }, data: { dataHeaders: { Authorization: 'Bearer {{api_key}}' } } };
    sealWrite('Plugin', 'update', update, keyring);
    expect(JSON.stringify(update)).not.toContain('Bearer');
  });

  it('seals the GitHub token setting, and no other setting', () => {
    const token = { where: { key: 'github_token' }, create: { key: 'github_token', value: 'ghp_1' }, update: { value: 'ghp_1' } };
    sealWrite('Setting', 'upsert', token, keyring);
    expect(token.create.value).toStartWith('$enc:v2:');
    expect(token.update.value).toStartWith('$enc:v2:');

    const other = { where: { key: 'welcome_screen' }, create: { key: 'welcome_screen', value: '{}' }, update: { value: '{}' } };
    sealWrite('Setting', 'upsert', other, keyring);
    expect(other.create.value).toBe('{}');
  });

  it('leaves reads and other models alone', () => {
    const read = { where: { id: 1 }, data: { headers: { a: 'b' } } };
    sealWrite('DataSource', 'findUnique', read, keyring);
    sealWrite('Device', 'update', { data: { headers: { a: 'b' } } }, keyring);
    expect(read.data.headers).toEqual({ a: 'b' });
  });
});
