import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthResponse, User } from '@kanban/shared';
import { compare, hash, hashSync } from 'bcryptjs';
import { isUniqueViolation } from '../database/database.module.js';
import type { LoginDto, RegisterDto } from './dto.js';
import { TokenService } from './token.service.js';
import { UsersRepository } from './users.repository.js';

const BCRYPT_ROUNDS = 10;
// Compared against when the email doesn't exist, so a login takes the same time either way
// and response timing doesn't reveal which emails have accounts.
const DUMMY_HASH = hashSync('not-a-real-password', BCRYPT_ROUNDS);

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly tokens: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const passwordHash = await hash(dto.password, BCRYPT_ROUNDS);
    try {
      const user = await this.users.create(dto.email, dto.name, passwordHash);
      return this.respond(user);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const found = await this.users.findByEmail(dto.email);
    const ok = await compare(dto.password, found?.passwordHash ?? DUMMY_HASH);
    if (!found || !ok) {
      // Same message for both cases, so the API doesn't reveal which emails exist.
      throw new UnauthorizedException('Invalid email or password');
    }
    const { passwordHash: _hash, ...user } = found;
    return this.respond(user);
  }

  async me(userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Account no longer exists');
    return user;
  }

  private async respond(user: User): Promise<AuthResponse> {
    return { accessToken: await this.tokens.sign(user), user };
  }
}
