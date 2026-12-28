import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { PinAuthService } from '../pin-auth.service';
import { verifySignedPath } from '../../common/utils/signed-url';

/**
 * For rendered images that devices and <img> tags load. One of these opens it:
 * - a signed URL (exp + sig), as handed to devices in /api/display,
 * - the session in ?token=, as the web app puts it on <img> URLs,
 * - the session in an Authorization header.
 * Use with @Public(), which only skips the header-only PIN guard.
 */
@Injectable()
export class ImageAccessGuard implements CanActivate {
  constructor(private readonly pinAuthService: PinAuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const path = req.originalUrl.split('?')[0];

    if (verifySignedPath(path, req.query.exp, req.query.sig)) return true;

    const header = req.headers.authorization;
    const bearer = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined;
    const token = typeof req.query.token === 'string' ? req.query.token : bearer;
    if (token && token.length <= 128 && this.pinAuthService.validateSession(token)) return true;

    throw new UnauthorizedException('Sign in, or use the link Inker gave the device');
  }
}
