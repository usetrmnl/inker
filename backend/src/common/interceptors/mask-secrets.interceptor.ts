import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { maskHeaders } from '../utils/secret-headers';

/**
 * Plugins come back from many routes, also inside instances and playlists.
 * Rather than masking in each one, every API response is checked here: any
 * dataHeaders object in it is masked. Inker's own fetching and rendering use
 * the services directly and keep the real values.
 */
@Injectable()
export class MaskSecretsInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => maskSecretFields(data)));
  }
}

export function maskSecretFields(value: unknown, depth = 0): unknown {
  if (depth > 32 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => maskSecretFields(item, depth + 1));
  // Plain objects only: leave Dates, Buffers and streams alone.
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] =
      key === 'dataHeaders' && item && typeof item === 'object' && !Array.isArray(item)
        ? maskHeaders(item as Record<string, string>)
        : maskSecretFields(item, depth + 1);
  }
  return out;
}
