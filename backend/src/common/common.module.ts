import { Global, Module } from '@nestjs/common';
import { EncryptionService } from './services/encryption.service';
import { SecretsMigrationService } from './services/secrets-migration.service';

@Global()
@Module({
  providers: [EncryptionService, SecretsMigrationService],
  exports: [EncryptionService],
})
export class CommonModule {}
