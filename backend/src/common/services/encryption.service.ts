import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { getKeyring, Keyring } from '../crypto/keyring';

/** Tests may provide their own keyring under this token. */
export const KEYRING = Symbol('KEYRING');

/**
 * Encrypts plugin secret settings and OAuth tokens (AES-256-GCM).
 * The keys are in common/crypto/keyring.ts: ENCRYPTION_KEY, or a random key
 * Inker keeps in uploads/.inker-key.
 */
@Injectable()
export class EncryptionService implements OnModuleInit {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly keyring: Keyring;

  constructor(@Optional() @Inject(KEYRING) keyring?: Keyring) {
    this.keyring = keyring ?? getKeyring();
  }

  onModuleInit() {
    if (this.keyring.source === 'temporary') {
      this.logger.warn('No ENCRYPTION_KEY and no database folder for a key file: secrets are lost on restart.');
    } else {
      this.logger.log(`Secrets are encrypted with the ${this.keyring.source} (key ${this.keyring.currentId}).`);
    }
  }

  encrypt(plaintext: string): string {
    return this.keyring.encrypt(plaintext);
  }

  decrypt(ciphertext: string): string {
    return this.keyring.decrypt(ciphertext);
  }

  /** True when the value is already encrypted with the current key. */
  isCurrent(ciphertext: string): boolean {
    return this.keyring.isCurrent(ciphertext);
  }

  encryptObject(obj: Record<string, any>): Record<string, string> {
    const encrypted: Record<string, string> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined && value !== null) {
        encrypted[key] = this.encrypt(String(value));
      }
    }
    return encrypted;
  }

  decryptObject(obj: Record<string, any>): Record<string, string> {
    const decrypted: Record<string, string> = {};
    for (const [key, value] of Object.entries(obj)) {
      try {
        decrypted[key] = this.decrypt(String(value));
      } catch {
        this.logger.warn(`Failed to decrypt field "${key}"`);
        decrypted[key] = '';
      }
    }
    return decrypted;
  }
}
