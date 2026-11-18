import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/**
 * Every environment variable the API reads. The app refuses to start if one is missing or
 * invalid, so a bad deployment fails at boot instead of on the first request.
 */
export class Env {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  /** Long and random in production. 32 characters is the minimum accepted. */
  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  /** Token lifetime in a format jsonwebtoken understands, e.g. "12h". */
  @IsString()
  @IsNotEmpty()
  JWT_EXPIRES_IN = '12h';

  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL = 'info';

  /** The web client's origin, allowed by CORS for REST and WebSocket requests. */
  @IsOptional()
  @IsString()
  CORS_ORIGIN = 'http://localhost:5173';
}

/** Used by ConfigModule: turns raw strings into a typed, validated Env or throws. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return env;
}
