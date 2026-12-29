import { Module, forwardRef, OnModuleInit } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { ScreenDesignerModule } from '../screen-designer/screen-designer.module';
import { PluginsService } from './plugins.service';
import { PluginRendererService } from './plugin-renderer.service';
import { OAuthService } from './oauth/oauth.service';
import { PluginsController } from './plugins.controller';

@Module({
  imports: [PrismaModule, AuthModule, SettingsModule, forwardRef(() => ScreenDesignerModule)],
  controllers: [PluginsController],
  providers: [PluginsService, PluginRendererService, OAuthService],
  exports: [PluginsService, PluginRendererService, OAuthService],
})
export class PluginsModule implements OnModuleInit {
  constructor(private readonly pluginsService: PluginsService) {}

  async onModuleInit() {
    try {
      await this.pluginsService.cleanupStalePlugins();
      await this.pluginsService.seedBuiltinPlugins();
      await this.pluginsService.sealPlainSecretSettings();
    } catch {
      // Non-critical — skip if DB not ready
    }
  }
}
