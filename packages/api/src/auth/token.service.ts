import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { UserRef } from '@kanban/shared';

/** The user attached to an authenticated request or socket. */
export type AuthUser = UserRef;

interface TokenPayload {
  sub: string;
  name: string;
}

/**
 * Signs and verifies access tokens. The REST guard and (from M2) the WebSocket handshake
 * both use `verify`, so there is exactly one place that decides whether a token is valid.
 */
@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  sign(user: AuthUser): Promise<string> {
    const payload: TokenPayload = { sub: user.id, name: user.name };
    return this.jwt.signAsync(payload);
  }

  /** Returns the user for a valid token, or `null` if it's missing, invalid or expired. */
  async verify(token: string | undefined | null): Promise<AuthUser | null> {
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<TokenPayload>(token);
      return { id: payload.sub, name: payload.name };
    } catch {
      return null;
    }
  }
}
