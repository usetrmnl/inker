import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';

/**
 * The keys Inker encrypts stored secrets with (AES-256-GCM).
 *
 * The current key is ENCRYPTION_KEY when it is set. Otherwise it is a random
 * key that Inker makes at first start and keeps next to the database, in
 * uploads/.inker-key (readable by the inker user only, never served).
 *
 * Every value names the key it was made with: v2:<key id>:<iv>:<tag>:<data>.
 * So a value made with the key file still opens after ENCRYPTION_KEY is set,
 * and the start-up migration re-encrypts it with the current key.
 *
 * Values from before 0.8.0 (iv:tag:data, no key id) were made with a key
 * derived from ENCRYPTION_KEY, from ADMIN_PIN or from the fixed default.
 * They are tried with each of those keys, only to be read and re-encrypted.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const LEGACY_SALT = 'inker-plugin-settings';
const LEGACY_DEFAULT_SECRET = 'inker-default-key';
const PREFIX = 'v2:';

/** A sealed JSON field is stored as { "$enc": "v2:..." }; a sealed text field as "$enc:v2:...". */
export const SEALED_KEY = '$enc';
const SEALED_STRING_PREFIX = '$enc:';

export interface KeyringOptions {
  encryptionKey?: string;
  adminPin?: string;
  /** Where the generated key is kept. Without one (tests), a key is made for this process only. */
  keyFile?: string;
}

const deriveLegacy = (secret: string) => scryptSync(secret, LEGACY_SALT, 32);
const keyId = (key: Buffer) => createHash('sha256').update(key).digest('hex').slice(0, 8);

export class Keyring {
  readonly currentId: string;
  readonly source: 'ENCRYPTION_KEY' | 'key file' | 'temporary';
  private readonly current: Buffer;
  private readonly byId = new Map<string, Buffer>();
  private readonly legacy: Buffer[];

  constructor(options: KeyringOptions) {
    const fileKey = options.keyFile ? loadKeyFile(options.keyFile, !options.encryptionKey) : undefined;

    if (options.encryptionKey) {
      this.current = deriveLegacy(options.encryptionKey);
      this.source = 'ENCRYPTION_KEY';
    } else if (fileKey) {
      this.current = fileKey;
      this.source = 'key file';
    } else {
      this.current = randomBytes(32);
      this.source = 'temporary';
    }
    this.currentId = keyId(this.current);

    for (const key of [this.current, fileKey]) if (key) this.byId.set(keyId(key), key);

    const pin = options.adminPin?.trim();
    const legacy: Buffer[] = [];
    if (options.encryptionKey) legacy.push(deriveLegacy(options.encryptionKey));
    if (pin && pin !== '1111') legacy.push(deriveLegacy(pin));
    legacy.push(deriveLegacy(LEGACY_DEFAULT_SECRET));
    this.legacy = legacy;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.current, iv);
    const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${this.currentId}:${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`;
  }

  decrypt(ciphertext: string): string {
    if (ciphertext.startsWith(PREFIX)) {
      const [, id, iv, tag, data] = ciphertext.split(':');
      const key = this.byId.get(id);
      if (!key) throw new Error(`Encrypted with a key Inker does not have (${id})`);
      return open(key, iv, tag, data);
    }
    const parts = ciphertext.split(':');
    if (parts.length !== 3) throw new Error('Invalid encrypted format');
    for (const key of this.legacy) {
      try {
        return open(key, parts[0], parts[1], parts[2]);
      } catch {
        // try the next key
      }
    }
    throw new Error('None of the old keys opens this value');
  }

  /** True when the value is already encrypted with the current key. */
  isCurrent(ciphertext: string): boolean {
    return ciphertext.startsWith(`${PREFIX}${this.currentId}:`);
  }

  sealJson(value: unknown): unknown {
    if (!isPlainValue(value) || isSealedJson(value)) return value;
    return { [SEALED_KEY]: this.encrypt(JSON.stringify(value)) };
  }

  sealString(value: string): string {
    return value.startsWith(SEALED_STRING_PREFIX) ? value : SEALED_STRING_PREFIX + this.encrypt(value);
  }

  /**
   * Opens every sealed value in a query result, at any depth (includes too).
   * A value that cannot be opened becomes null, and onError hears about it.
   */
  openDeep<T>(value: T, onError?: (err: Error) => void): T {
    return walk(value, this, onError, 0) as T;
  }
}

function open(key: Buffer, iv: string, tag: string, data: string): string {
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return decipher.update(Buffer.from(data, 'base64'), undefined, 'utf8') + decipher.final('utf8');
}

export function isSealedJson(value: unknown): value is { [SEALED_KEY]: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === SEALED_KEY && typeof (value as any)[SEALED_KEY] === 'string';
}

export function isSealedString(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(SEALED_STRING_PREFIX + PREFIX);
}

/** The ciphertext inside a sealed JSON or text value. */
export function sealedCiphertext(value: unknown): string | undefined {
  if (isSealedJson(value)) return value[SEALED_KEY];
  if (isSealedString(value)) return value.slice(SEALED_STRING_PREFIX.length);
  return undefined;
}

/** Plain objects and arrays only: not Dates, Buffers or Prisma's null markers. */
function isPlainValue(value: unknown): boolean {
  if (Array.isArray(value)) return true;
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

function walk(value: unknown, keyring: Keyring, onError: ((err: Error) => void) | undefined, depth: number): unknown {
  if (depth > 32 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (!isSealedString(value)) return value;
    try {
      return keyring.decrypt(value.slice(SEALED_STRING_PREFIX.length));
    } catch (err) {
      onError?.(err as Error);
      return null;
    }
  }
  if (typeof value !== 'object') return value;
  if (isSealedJson(value)) {
    try {
      return JSON.parse(keyring.decrypt(value[SEALED_KEY]));
    } catch (err) {
      onError?.(err as Error);
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = walk(value[i], keyring, onError, depth + 1);
    return value;
  }
  if (!isPlainValue(value)) return value;
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) record[key] = walk(record[key], keyring, onError, depth + 1);
  return record;
}

/** Reads the key file, or makes it (only the inker user can read it). */
function loadKeyFile(path: string, create: boolean): Buffer | undefined {
  try {
    return parseKey(readFileSync(path, 'utf8'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  if (!create) return undefined;
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err; // another process made it first
  }
  return parseKey(readFileSync(path, 'utf8'));
}

function parseKey(text: string): Buffer {
  const hex = text.trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('The key file does not hold a 64-character hex key');
  return Buffer.from(hex, 'hex');
}

/** uploads/.inker-key next to the database, or INKER_KEY_FILE. */
export function defaultKeyFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.INKER_KEY_FILE) return resolve(env.INKER_KEY_FILE);
  const url = env.DATABASE_URL;
  if (!url?.startsWith('file:')) return undefined;
  return resolve(dirname(resolve(url.slice('file:'.length))), '.inker-key');
}

let shared: Keyring | undefined;

/** The keyring of this process, made from the environment when first needed. */
export function getKeyring(): Keyring {
  shared ??= new Keyring({
    encryptionKey: process.env.ENCRYPTION_KEY || undefined,
    adminPin: process.env.ADMIN_PIN,
    keyFile: defaultKeyFile(),
  });
  return shared;
}
