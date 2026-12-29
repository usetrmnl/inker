import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getKeyring, Keyring } from '../common/crypto/keyring';

/**
 * Secrets that Prisma encrypts on the way in and opens on the way out, so
 * no service can store them in plain text by mistake:
 * - DataSource.headers and Plugin.dataHeaders (API keys, tokens),
 * - the settings named in SECRET_SETTING_KEYS (the GitHub token).
 *
 * Plugin secret settings and OAuth tokens are encrypted by the plugin code
 * itself (EncryptionService), with the same keys.
 */
export const SECRET_JSON_FIELDS: Record<string, string[]> = {
  DataSource: ['headers'],
  Plugin: ['dataHeaders'],
};
export const SECRET_SETTING_KEYS = new Set(['github_token']);

const WRITES = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert']);

const logger = new Logger('SecretFields');

/** Seals the secret fields of a write, in place. */
export function sealWrite(model: string, operation: string, args: any, keyring: Keyring): void {
  if (!WRITES.has(operation) || !args) return;
  const fields = SECRET_JSON_FIELDS[model];
  const datas: any[] = [];
  for (const part of [args.data, args.create, args.update]) {
    if (Array.isArray(part)) datas.push(...part);
    else if (part && typeof part === 'object') datas.push(part);
  }

  for (const data of datas) {
    if (fields) {
      for (const field of fields) if (data[field] !== undefined) data[field] = keyring.sealJson(data[field]);
    }
    if (model === 'Setting') {
      const key = data.key ?? args.where?.key ?? args.create?.key;
      if (SECRET_SETTING_KEYS.has(key) && typeof data.value === 'string' && data.value !== '') {
        data.value = keyring.sealString(data.value);
      }
    }
  }
}

let warned = false;

export const secretFieldsExtension = Prisma.defineExtension({
  name: 'secret-fields',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const keyring = getKeyring();
        sealWrite(model, operation, args, keyring);
        const result = await query(args);
        return keyring.openDeep(result, (err) => {
          if (!warned) logger.warn(`A stored secret could not be opened: ${err.message}. Re-enter it.`);
          warned = true;
        });
      },
    },
  },
});
