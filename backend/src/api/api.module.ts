import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { ApiController } from './api.controller';
import { DisplayService } from './display/display.service';
import { DefaultScreenService } from './display/default-screen.service';
import { SleepScreenService } from './display/sleep-screen.service';
import { SetupService } from './setup/setup.service';
import { SetupScreenService } from './setup/setup-screen.service';
import { LogService } from './log/log.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ScreenDesignerModule } from '../screen-designer/screen-designer.module';
import { SettingsModule } from '../settings/settings.module';
import { PluginsModule } from '../plugins/plugins.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ScreenDesignerModule,
    SettingsModule,
    PluginsModule,
    // Serve static files from assets directory at /assets path
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'assets'),
      serveRoot: '/assets',
      serveStaticOptions: {
        index: false,
        fallthrough: true,
      },
      // No index.html fallback: a missing asset is a plain 404, not a 500.
      exclude: ['/assets/(.*)'],
    }),
  ],
  controllers: [ApiController],
  providers: [DisplayService, DefaultScreenService, SleepScreenService, SetupService, SetupScreenService, LogService],
  exports: [DisplayService, DefaultScreenService, SleepScreenService, SetupService, SetupScreenService, LogService],
})
export class ApiModule {}
