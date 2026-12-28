import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { TerminusModule } from '@nestjs/terminus';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { DevicesModule } from './devices/devices.module';
import { ScreensModule } from './screens/screens.module';
import { PlaylistsModule } from './playlists/playlists.module';
import { ExtensionsModule } from './extensions/extensions.module';
import { DataSourcesModule } from './data-sources/data-sources.module';
import { CustomWidgetsModule } from './custom-widgets/custom-widgets.module';
import { FirmwareModule } from './firmware/firmware.module';
import { HealthModule } from './health/health.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ApiModule } from './api/api.module';
import { JobsModule } from './jobs/jobs.module';
import { CommonModule } from './common/common.module';
import { ScreenDesignerModule } from './screen-designer/screen-designer.module';
import { EventsModule } from './events/events.module';
import { SettingsModule } from './settings/settings.module';
import { PluginsModule } from './plugins/plugins.module';
import { ModelsModule } from './models/models.module';
import { configuration } from './config/configuration';
import { validationSchema } from './config/validation.schema';

const PUBLIC_UPLOAD_FOLDERS = ['screens', 'firmware', 'widgets', 'captures', 'drawings'];

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      envFilePath: ['.env.local', '.env'],
    }),

    // Rate limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [{
        ttl: config.get<number>('throttle.ttl', 60) * 1000,
        limit: config.get<number>('throttle.limit', 100),
      }],
    }),

    // Scheduled tasks (in-process cron)
    ScheduleModule.forRoot(),

    // Health checks
    TerminusModule,

    // Folder by folder, because uploads/ itself also holds the database.
    // Use process.cwd() for consistent path resolution in Docker
    ServeStaticModule.forRoot(
      ...PUBLIC_UPLOAD_FOLDERS.map((folder) => ({
        rootPath: join(process.cwd(), 'uploads', folder),
        serveRoot: `/uploads/${folder}`,
        serveStaticOptions: { index: false },
        // No index.html fallback: a file that is not there is a plain 404,
        // not a 500 from looking for uploads/<folder>/index.html.
        exclude: [`/uploads/${folder}/(.*)`],
      })),
    ),

    // Core modules
    PrismaModule,
    CommonModule,
    HealthModule,

    // Feature modules
    AuthModule,
    ApiModule,
    DevicesModule,
    ScreensModule,
    PlaylistsModule,
    ExtensionsModule,
    DataSourcesModule,
    CustomWidgetsModule,
    FirmwareModule,
    DashboardModule,
    JobsModule,
    ScreenDesignerModule,
    EventsModule,
    SettingsModule,
    PluginsModule,
    ModelsModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}