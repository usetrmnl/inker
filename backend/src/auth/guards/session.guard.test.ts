import { describe, it, expect, beforeEach } from 'bun:test';
import { SessionGuard } from './session.guard';
import { createMock } from '../../test/mocks/helpers';
import { UnauthorizedException } from '@nestjs/common';

describe('SessionGuard', () => {
  let guard: SessionGuard;
  let mockReflector: any;
  let mockSessionService: any;

  beforeEach(() => {
    mockReflector = {
      getAllAndOverride: createMock().mockReturnValue(false),
    };
    mockSessionService = {
      validateSession: createMock().mockReturnValue(true),
    };
    guard = new SessionGuard(mockReflector, mockSessionService);
  });

  const createMockContext = (authHeader?: string) => ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        headers: authHeader ? { authorization: authHeader } : {},
      }),
    }),
  });

  it('should allow public routes', () => {
    mockReflector.getAllAndOverride.mockReturnValue(true);
    const context = createMockContext();
    expect(guard.canActivate(context as any)).toBe(true);
  });

  it('should throw when no authorization header', () => {
    const context = createMockContext();
    expect(() => guard.canActivate(context as any)).toThrow(UnauthorizedException);
  });

  it('should throw when token format is invalid', () => {
    const context = createMockContext('InvalidFormat');
    expect(() => guard.canActivate(context as any)).toThrow(UnauthorizedException);
  });

  it('should throw when session is invalid', () => {
    mockSessionService.validateSession.mockReturnValue(false);
    const context = createMockContext('Bearer invalid-token');
    expect(() => guard.canActivate(context as any)).toThrow(UnauthorizedException);
  });

  it('should allow valid session token', () => {
    const context = createMockContext('Bearer valid-token');
    expect(guard.canActivate(context as any)).toBe(true);
    expect(mockSessionService.validateSession.calls[0][0]).toBe('valid-token');
  });
});
