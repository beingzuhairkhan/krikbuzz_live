import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../../src/common/guards/roles.guard';

function contextFor(role: 'fan' | 'admin'): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(['admin']),
  } as unknown as Reflector;
  const guard = new RolesGuard(reflector);

  it('allows admin requests', () => {
    expect(guard.canActivate(contextFor('admin'))).toBe(true);
  });

  it('returns a forbidden error for fan requests', () => {
    expect(() => guard.canActivate(contextFor('fan'))).toThrow(ForbiddenException);
  });
});
