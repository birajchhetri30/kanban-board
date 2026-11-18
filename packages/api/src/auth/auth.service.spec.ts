import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import { AuthService } from './auth.service.js';
import type { TokenService } from './token.service.js';
import type { UsersRepository } from './users.repository.js';

const alice = { id: 'u1', email: 'alice@example.com', name: 'Alice' };

function setup() {
  const users = {
    create: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
  };
  const tokens = { sign: vi.fn().mockResolvedValue('token-123') };
  const service = new AuthService(
    users as unknown as UsersRepository,
    tokens as unknown as TokenService,
  );
  return { service, users, tokens };
}

describe('AuthService', () => {
  describe('register', () => {
    it('stores a bcrypt hash, never the password, and returns a token', async () => {
      const { service, users } = setup();
      users.create.mockResolvedValue(alice);

      const result = await service.register({ ...alice, password: 'password123' });

      const stored = users.create.mock.calls[0][2] as string;
      expect(stored).not.toBe('password123');
      expect(await compare('password123', stored)).toBe(true);
      expect(result).toEqual({ accessToken: 'token-123', user: alice });
    });

    it('turns a duplicate email into 409', async () => {
      const { service, users } = setup();
      users.create.mockRejectedValue({ code: '23505' });
      await expect(
        service.register({ ...alice, password: 'password123' }),
      ).rejects.toThrow(ConflictException);
    });

    it('rethrows other database errors', async () => {
      const { service, users } = setup();
      users.create.mockRejectedValue(new Error('connection lost'));
      await expect(
        service.register({ ...alice, password: 'password123' }),
      ).rejects.toThrow('connection lost');
    });
  });

  describe('login', () => {
    it('returns a token for the right password, without the hash', async () => {
      const { service, users } = setup();
      users.findByEmail.mockResolvedValue({
        ...alice,
        passwordHash: await hash('password123', 4),
      });
      const result = await service.login({ email: alice.email, password: 'password123' });
      expect(result).toEqual({ accessToken: 'token-123', user: alice });
    });

    it('gives the same 401 for a wrong password and an unknown email', async () => {
      const { service, users } = setup();
      users.findByEmail.mockResolvedValueOnce({
        ...alice,
        passwordHash: await hash('password123', 4),
      });
      const wrongPassword = service.login({ email: alice.email, password: 'nope-nope' });
      await expect(wrongPassword).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );

      users.findByEmail.mockResolvedValueOnce(undefined);
      const unknownEmail = service.login({
        email: 'who@example.com',
        password: 'password123',
      });
      await expect(unknownEmail).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
    });
  });

  describe('me', () => {
    it('returns the user, or 401 if the account is gone', async () => {
      const { service, users } = setup();
      users.findById.mockResolvedValueOnce(alice).mockResolvedValueOnce(undefined);
      await expect(service.me('u1')).resolves.toEqual(alice);
      await expect(service.me('u1')).rejects.toThrow(UnauthorizedException);
    });
  });
});
