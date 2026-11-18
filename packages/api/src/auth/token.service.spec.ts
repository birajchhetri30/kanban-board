import { JwtService } from '@nestjs/jwt';
import { TokenService } from './token.service.js';

const secret = 'x'.repeat(32);

describe('TokenService', () => {
  const service = new TokenService(
    new JwtService({ secret, signOptions: { expiresIn: '1h' } }),
  );

  it('verifies a token it signed', async () => {
    const token = await service.sign({ id: 'u1', name: 'Alice' });
    await expect(service.verify(token)).resolves.toEqual({ id: 'u1', name: 'Alice' });
  });

  it('returns null for a missing, malformed, foreign or expired token', async () => {
    const foreign = await new JwtService({ secret: 'y'.repeat(32) }).signAsync({
      sub: 'u1',
    });
    const expired = await new JwtService({ secret }).signAsync(
      { sub: 'u1', name: 'A' },
      { expiresIn: -10 },
    );
    for (const token of [undefined, null, '', 'not.a.jwt', foreign, expired]) {
      await expect(service.verify(token)).resolves.toBeNull();
    }
  });
});
