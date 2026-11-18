import {
  type ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Knex } from 'knex';
import { BoardAccessService, isUuid } from './board-access.service.js';
import { BoardRoleGuard } from './roles.js';

const BOARD = '6b1f0b6e-1c1a-4a7e-9a39-0d1c2b3a4f5e';

function contextFor(boardId?: string) {
  const req: Record<string, unknown> = { user: { id: 'u1' }, params: { boardId } };
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
}

function guardWith(roles: string[] | undefined, requireRole = vi.fn()) {
  const reflector = { getAllAndOverride: vi.fn(() => roles) } as unknown as Reflector;
  const access = { requireRole } as unknown as BoardAccessService;
  return new BoardRoleGuard(reflector, access);
}

function serviceReturning(row: unknown) {
  const query = {
    where: vi.fn().mockReturnThis(),
    first: vi.fn().mockResolvedValue(row),
  };
  const db = vi.fn(() => query) as unknown as Knex;
  return { service: new BoardAccessService(db), db };
}

describe('BoardRoleGuard', () => {
  it('does nothing on routes without @Roles()', async () => {
    const requireRole = vi.fn();
    await expect(
      guardWith(undefined, requireRole).canActivate(contextFor().context),
    ).resolves.toBe(true);
    expect(requireRole).not.toHaveBeenCalled();
  });

  it('checks the role for the route board and stores it on the request', async () => {
    const requireRole = vi.fn().mockResolvedValue('editor');
    const { context, req } = contextFor(BOARD);
    await expect(
      guardWith(['owner', 'editor'], requireRole).canActivate(context),
    ).resolves.toBe(true);
    expect(requireRole).toHaveBeenCalledWith(BOARD, 'u1', ['owner', 'editor']);
    expect(req.boardRole).toBe('editor');
  });

  it('passes an empty board id when the route has none', async () => {
    const requireRole = vi.fn().mockResolvedValue('owner');
    await guardWith(['owner'], requireRole).canActivate(contextFor().context);
    expect(requireRole).toHaveBeenCalledWith('', 'u1', ['owner']);
  });
});

describe('BoardAccessService', () => {
  it('returns null for a malformed board id without querying', async () => {
    const { service, db } = serviceReturning({ role: 'owner' });
    await expect(service.getRole('not-a-uuid', 'u1')).resolves.toBeNull();
    expect(db).not.toHaveBeenCalled();
  });

  it('returns the role, or null for a non-member', async () => {
    await expect(
      serviceReturning({ role: 'viewer' }).service.getRole(BOARD, 'u1'),
    ).resolves.toBe('viewer');
    await expect(
      serviceReturning(undefined).service.getRole(BOARD, 'u1'),
    ).resolves.toBeNull();
  });

  it('requireRole: 404 for non-members, 403 for the wrong role, role otherwise', async () => {
    await expect(
      serviceReturning(undefined).service.requireRole(BOARD, 'u1', ['owner']),
    ).rejects.toThrow(NotFoundException);
    await expect(
      serviceReturning({ role: 'viewer' }).service.requireRole(BOARD, 'u1', [
        'owner',
        'editor',
      ]),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      serviceReturning({ role: 'editor' }).service.requireRole(BOARD, 'u1', [
        'owner',
        'editor',
      ]),
    ).resolves.toBe('editor');
  });

  it('isUuid accepts only well-formed ids', () => {
    expect(isUuid(BOARD)).toBe(true);
    expect(isUuid('123')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
