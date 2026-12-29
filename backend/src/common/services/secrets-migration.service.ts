import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { getKeyring, isSealedJson, isSealedString, Keyring, sealedCiphertext } from '../crypto/keyring';
import { SECRET_SETTING_KEYS } from '../../prisma/secret-fields';

interface Counts {
  sealed: number;
  failed: number;
}

/**
 * At every start: every stored secret that is in plain text, or encrypted
 * with an older key (ADMIN_PIN, the old default, a replaced key file), is
 * encrypted again with the current key. Usually there is nothing to do.
 *
 * It reads the stored values with raw SQL, so it sees what is really on
 * disk, and writes with raw SQL, so no updatedAt changes.
 */
@Injectable()
export class SecretsMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SecretsMigrationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      await this.run(getKeyring());
    } catch (err) {
      this.logger.error(`Could not check the stored secrets: ${(err as Error).message}`);
    }
  }

  async run(keyring: Keyring): Promise<Counts> {
    const counts: Counts = { sealed: 0, failed: 0 };
    await this.jsonColumn(keyring, counts, 'data_sources', 'headers');
    await this.jsonColumn(keyring, counts, 'plugins', 'data_headers');
    await this.settings(keyring, counts);
    await this.pluginInstances(keyring, counts);

    if (counts.sealed > 0) {
      // SQLite keeps old page contents in the WAL file and in free pages, so
      // the plain-text values would still be readable in a copy of the file.
      // Write the WAL back, then rebuild the file without the old pages.
      await this.prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
      await this.prisma.$executeRawUnsafe('VACUUM');
      this.logger.log(`Encrypted ${counts.sealed} stored secret(s) with the current key, and removed the old copies.`);
    }
    if (counts.failed > 0) {
      this.logger.warn(
        `${counts.failed} stored secret(s) could not be opened with any known key and were left as they are. ` +
          'Re-enter them in Inker (data sources, plugin settings, Settings → API).',
      );
    }
    return counts;
  }

  /** A JSON column that holds a whole secret object: stored as { "$enc": ... }. */
  private async jsonColumn(keyring: Keyring, counts: Counts, table: string, column: string) {
    // CAST: Prisma would otherwise hand back the JSON column already parsed.
    const rows = await this.prisma.$queryRawUnsafe<{ id: number; value: string | null }[]>(
      `SELECT id, CAST(${column} AS TEXT) AS value FROM ${table} WHERE ${column} IS NOT NULL`,
    );
    for (const row of rows) {
      const stored = parseJson(row.value);
      if (stored === undefined) {
        this.logger.warn(`${table}.${column} of row ${row.id} is not JSON; left as it is.`);
        continue;
      }
      if (stored === null || (typeof stored === 'object' && Object.keys(stored as object).length === 0)) continue;

      let plain: unknown = stored;
      if (isSealedJson(stored)) {
        if (keyring.isCurrent(sealedCiphertext(stored)!)) continue;
        try {
          plain = JSON.parse(keyring.decrypt(sealedCiphertext(stored)!));
        } catch {
          counts.failed++;
          continue;
        }
      }
      const sealed = JSON.stringify(keyring.sealJson(plain));
      await this.prisma.$executeRawUnsafe(`UPDATE ${table} SET ${column} = ? WHERE id = ?`, sealed, row.id);
      counts.sealed++;
    }
  }

  private async settings(keyring: Keyring, counts: Counts) {
    const rows = await this.prisma.$queryRawUnsafe<{ id: number; key: string; value: string }[]>(
      'SELECT id, key, value FROM settings',
    );
    for (const row of rows) {
      if (!SECRET_SETTING_KEYS.has(row.key) || !row.value) continue;
      let plain = row.value;
      if (isSealedString(row.value)) {
        if (keyring.isCurrent(sealedCiphertext(row.value)!)) continue;
        try {
          plain = keyring.decrypt(sealedCiphertext(row.value)!);
        } catch {
          counts.failed++;
          continue;
        }
      }
      await this.prisma.$executeRawUnsafe('UPDATE settings SET value = ? WHERE id = ?', keyring.sealString(plain), row.id);
      counts.sealed++;
    }
  }

  /** Plugin secret settings and OAuth tokens: each value is a ciphertext of its own. */
  private async pluginInstances(keyring: Keyring, counts: Counts) {
    const rows = await this.prisma.$queryRawUnsafe<
      { id: number; settings_encrypted: string | null; oauth_token: string | null; oauth_refresh_token: string | null }[]
    >(
      'SELECT id, CAST(settings_encrypted AS TEXT) AS settings_encrypted, oauth_token, oauth_refresh_token FROM plugin_instances',
    );

    const again = (value: string): string | undefined => {
      if (keyring.isCurrent(value)) return undefined;
      try {
        return keyring.encrypt(keyring.decrypt(value));
      } catch {
        counts.failed++;
        return undefined;
      }
    };

    for (const row of rows) {
      let settingsChanged = false;
      const parsed = parseJson(row.settings_encrypted);
      const settings: Record<string, string> = parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
      for (const [key, value] of Object.entries(settings)) {
        if (typeof value !== 'string') continue;
        const next = again(value);
        if (next) {
          settings[key] = next;
          settingsChanged = true;
          counts.sealed++;
        }
      }
      if (settingsChanged) {
        await this.prisma.$executeRawUnsafe(
          'UPDATE plugin_instances SET settings_encrypted = ? WHERE id = ?',
          JSON.stringify(settings),
          row.id,
        );
      }
      for (const column of ['oauth_token', 'oauth_refresh_token'] as const) {
        const value = row[column];
        if (!value) continue;
        const next = again(value);
        if (next) {
          await this.prisma.$executeRawUnsafe(`UPDATE plugin_instances SET ${column} = ? WHERE id = ?`, next, row.id);
          counts.sealed++;
        }
      }
    }
  }
}

/** The stored JSON, or undefined when it is not JSON. Takes an already parsed value too. */
function parseJson(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
