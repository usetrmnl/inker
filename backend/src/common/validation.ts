import { ValidationPipe } from '@nestjs/common';

/**
 * The request validation every route uses (main.ts). Tests build it from
 * here too, so they see what the app sees.
 *
 * Note enableImplicitConversion: a list typed any[] needs @Type(() => Object),
 * or every object in it is turned into an empty array.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: {
      enableImplicitConversion: true,
    },
  });
}
