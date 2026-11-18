import {
  Controller,
  Get,
  Header,
  Inject,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import type { Response } from 'express';
import type { Knex } from 'knex';
import { Public } from '../auth/decorators.js';
import { KNEX } from '../database/database.module.js';
import { MetricsService } from './metrics.service.js';

const DB_TIMEOUT_MS = 2000;

/**
 * Endpoints for the platform rather than for users: a health check for Docker / load
 * balancers and Prometheus metrics. Both are public; in a real deployment they would only be
 * reachable from the internal network.
 */
@Controller()
export class OpsController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly metrics: MetricsService,
    @Inject(KNEX) private readonly db: Knex,
  ) {}

  /** 200 when the API can reach Postgres, 503 when it can't (with the reason). */
  @Public()
  @Get('health')
  async check(@Res() res: Response): Promise<void> {
    try {
      res.status(200).json(await this.health.check([() => this.database()]));
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      res.status(503).json(error.getResponse());
    }
  }

  @Public()
  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  async scrape(@Res() res: Response): Promise<void> {
    res
      .type(this.metrics.registry.contentType)
      .send(await this.metrics.registry.metrics());
  }

  /** Runs `SELECT 1`, giving up after 2 s so a hung database can't hang the check. */
  private async database() {
    const indicator = this.indicators.check('database');
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.db.raw('select 1'),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timed out')), DB_TIMEOUT_MS);
        }),
      ]);
      return indicator.up();
    } catch (error) {
      return indicator.down({ message: (error as Error).message });
    } finally {
      clearTimeout(timer);
    }
  }
}
