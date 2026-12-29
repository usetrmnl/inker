import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { secretFieldsExtension } from './secret-fields';

/**
 * Prisma service that manages database connection lifecycle.
 * Implements OnModuleInit to connect when the module initializes
 * and OnModuleDestroy to disconnect when the module is destroyed.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { level: 'query', emit: 'event' },
        { level: 'error', emit: 'stdout' },
        { level: 'warn', emit: 'stdout' },
      ],
    });

    // Log queries in development mode
    if (process.env.NODE_ENV === 'development') {
      this.$on('query' as never, (e: any) => {
        this.logger.debug(`Query: ${e.query} | Duration: ${e.duration}ms`);
      });
    }

    // Every query goes through the secret-fields extension: it encrypts
    // secrets on the way in and opens them on the way out. The extended
    // client keeps this class's methods, so Nest's hooks still run.
    return this.$extends(secretFieldsExtension) as unknown as this;
  }

  /**
   * Connect to the database when the module initializes
   */
  async onModuleInit() {
    try {
      await this.$connect();

      // Enable SQLite WAL mode for better read/write concurrency. WAL is persisted in
      // the database file header, so this only needs to take effect once, but running
      // it on every boot is cheap and idempotent. Non-fatal if it fails.
      try {
        await this.$queryRawUnsafe('PRAGMA journal_mode=WAL');
      } catch (pragmaError) {
        this.logger.warn(`Could not set SQLite WAL mode: ${(pragmaError as Error).message}`);
      }

      // Overwritten and deleted data is zeroed in the file, so an old secret
      // does not linger in a free page.
      try {
        await this.$queryRawUnsafe('PRAGMA secure_delete=ON');
      } catch (pragmaError) {
        this.logger.warn(`Could not set SQLite secure_delete: ${(pragmaError as Error).message}`);
      }

      this.logger.log('Database connection established');
    } catch (error) {
      this.logger.error('Failed to connect to database', error);
      throw error;
    }
  }

  /**
   * Disconnect from the database when the module is destroyed
   * This ensures graceful shutdown and proper cleanup of connections
   */
  async onModuleDestroy() {
    try {
      await this.$disconnect();
      this.logger.log('Database connection closed');
    } catch (error) {
      this.logger.error('Error disconnecting from database', error);
    }
  }

  /**
   * Clean all database tables (used for testing)
   */
  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Cannot clean database in production');
    }

    const models = Reflect.ownKeys(this).filter(
      (key) => key[0] !== '_' && key !== '$connect' && key !== '$disconnect',
    );

    return Promise.all(
      models.map((modelKey) => (this as any)[modelKey].deleteMany()),
    );
  }
}