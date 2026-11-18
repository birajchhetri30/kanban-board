import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { bearerToken, JwtAuthGuard } from './jwt-auth.guard.js';
import type { TokenService } from './token.service.js';

function contextFor(headers: Record<string, string>, type = 'http') {
  const req: { headers: Record<string, string>; user?: unknown } = { headers };
  const context = {
    getType: () => type,
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

function guardWith(isPublic: boolean, user: unknown) {
  const reflector = { getAllAndOverride: vi.fn(() => isPublic) } as unknown as Reflector;
  const tokens = { verify: vi.fn().mockResolvedValue(user) } as unknown as TokenService;
  return { guard: new JwtAuthGuard(reflector, tokens), tokens };
}

describe('bearerToken', () => {
  it.each([
    ['Bearer abc', 'abc'],
    ['bearer abc', 'abc'],
    ['Basic abc', null],
    ['Bearer', null],
    [undefined, null],
  ])('%s → %s', (header, expected) => {
    expect(bearerToken(header)).toBe(expected);
  });
});

describe('JwtAuthGuard', () => {
  it('lets public routes through without a token', async () => {
    const { guard, tokens } = guardWith(true, null);
    await expect(guard.canActivate(contextFor({}).context)).resolves.toBe(true);
    expect(tokens.verify).not.toHaveBeenCalled();
  });

  it('skips non-HTTP contexts (sockets authenticate when they connect)', async () => {
    const { guard } = guardWith(false, null);
    await expect(guard.canActivate(contextFor({}, 'ws').context)).resolves.toBe(true);
  });

  it('attaches the user for a valid token', async () => {
    const user = { id: 'u1', name: 'Alice' };
    const { guard, tokens } = guardWith(false, user);
    const { context, req } = contextFor({ authorization: 'Bearer good' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(tokens.verify).toHaveBeenCalledWith('good');
    expect(req.user).toEqual(user);
  });

  it('rejects a missing or invalid token with 401', async () => {
    const { guard } = guardWith(false, null);
    await expect(guard.canActivate(contextFor({}).context)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
