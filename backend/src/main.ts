import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const compression = require('compression');
import { WinstonModule } from 'nest-winston';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { createLoggerConfig } from './config/logger.config';
import { APP_VERSION } from './common/utils/version';
import { AccountService } from './auth/account.service';
import {
  corsOptions,
  parseAllowedHosts,
  parseCorsOrigins,
  refuseForeignChanges,
  refuseUnknownHosts,
} from './common/utils/origin-policy';

async function bootstrap() {
  // Create logger instance
  const logger = WinstonModule.createLogger(createLoggerConfig());

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
  });

  // nginx, on the same machine, names the visitor in X-Forwarded-For. Trust
  // only that hop, so req.ip is the visitor and the sign-in limit counts per
  // visitor, not for everyone at once. nginx appends the address itself, so
  // a visitor cannot fake it.
  app.set('trust proxy', 'loopback');

  // Get config service
  const configService = app.get(ConfigService);
  const port = configService.get<number>('port', 3000);
  const environment = configService.get<string>('environment', 'development');

  // Security middleware - allow cross-origin resource loading for images
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: environment === 'production',
  }));
  app.use(compression());

  // Inker answers only its own names (local ones, ALLOWED_HOSTS, API_URL),
  // and only its own pages may use it from a browser, plus any sites named
  // in CORS_ORIGINS (see common/utils/origin-policy.ts).
  const allowedHosts = parseAllowedHosts(process.env.ALLOWED_HOSTS, process.env.API_URL);
  app.use(refuseUnknownHosts(allowedHosts));
  const allowedOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);
  app.use(refuseForeignChanges(allowedOrigins));
  app.enableCors(corsOptions(allowedOrigins));

  // Global prefix - exclude /api routes since they're for device communication
  app.setGlobalPrefix('api', {
    exclude: ['health', 'ready', 'api/display', 'api/setup', 'api/setup/', 'api/log', 'api/device-images/design/:id', 'api/device-images/device/:id', 'api/device-images/screen/:id'],
  });

  // Global pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global filters
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global interceptors
  app.useGlobalInterceptors(new TransformInterceptor());

  // Swagger documentation setup
  if (environment !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Inker API')
      .setDescription('API documentation for Inker e-ink device management server')
      .setVersion(APP_VERSION)
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', name: 'X-Device-Key', in: 'header' }, 'device-key')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  // Graceful shutdown handling
  const shutdownSignals = ['SIGTERM', 'SIGINT'];
  shutdownSignals.forEach((signal) => {
    process.on(signal, async () => {
      logger.log(`Received ${signal}, starting graceful shutdown...`);
      try {
        await app.close();
        logger.log('Application closed successfully');
        process.exit(0);
      } catch (error) {
        logger.error('Error during graceful shutdown:', error);
        process.exit(1);
      }
    });
  });

  // Only nginx, in the same container, talks to the backend. It refuses
  // visitors from outside the local network, so nothing may go around it.
  await app.listen(port, '127.0.0.1');
  logger.log(`Inker Server running in ${environment} mode on 127.0.0.1:${port}`);

  if (allowedOrigins === '*') {
    logger.warn('WARNING: CORS_ORIGINS=* lets every website use Inker through the browser of whoever is signed in. Name the sites instead.');
  }

  if (environment !== 'production') {
    logger.log(`📚 API Documentation available at http://localhost:${port}/api/docs`);
  }

  // Last, so the setup code is the first thing seen at the end of the log.
  await app.get(AccountService).printSetupBanner();
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});