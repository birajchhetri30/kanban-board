import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import knex, { type Knex } from 'knex';
import { AppConfig } from '../config/app-config.service.js';

/** Injection token for the shared knex instance: `@Inject(KNEX) db: Knex`. */
export const KNEX = Symbol('KNEX');

/** One connection pool for the whole app, closed when the app shuts down. */
@Global()
@Module({
  providers: [
    {
      provide: KNEX,
      inject: [AppConfig],
      useFactory: (config: AppConfig): Knex =>
        knex({
          client: 'pg',
          connection: config.get('DATABASE_URL'),
          pool: { min: 0, max: 10 },
        }),
    },
  ],
  exports: [KNEX],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(KNEX) private readonly db: Knex) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}

/** Postgres error code for a unique-constraint violation. */
export const PG_UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === PG_UNIQUE_VIOLATION;
}
