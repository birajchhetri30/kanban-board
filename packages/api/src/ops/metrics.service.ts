import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';

export type SocketOutcome = 'ok' | 'rejected' | 'error';

/**
 * Prometheus metrics, served at /metrics. Each app instance has its own registry (not the
 * global default), so tests can start several apps without "already registered" errors.
 *
 * Route labels use the route pattern (`/boards/:boardId`), never the real URL, so the
 * number of label values stays small no matter how many boards exist.
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  private readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  private readonly httpErrors = new Counter({
    name: 'http_request_errors_total',
    help: 'HTTP responses with status 400 or higher',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [this.registry],
  });

  private readonly socketDuration = new Histogram({
    name: 'socket_event_duration_seconds',
    help: 'Time to handle a WebSocket event, from receiving it to the acknowledgement',
    labelNames: ['event', 'outcome'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
    registers: [this.registry],
  });

  private readonly socketErrors = new Counter({
    name: 'socket_event_errors_total',
    help: 'WebSocket events that were rejected or failed',
    labelNames: ['event', 'outcome'] as const,
    registers: [this.registry],
  });

  private readonly socketConnections = new Gauge({
    name: 'socket_connections',
    help: 'Open WebSocket connections',
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry }); // CPU, memory, event loop lag
  }

  /** Express middleware: times every request and counts error responses. */
  httpMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const stop = this.httpDuration.startTimer();
      res.on('finish', () => {
        const labels = {
          method: req.method,
          route: routeOf(req),
          status: String(res.statusCode),
        };
        stop(labels);
        if (res.statusCode >= 400) this.httpErrors.inc(labels);
      });
      next();
    };
  }

  recordSocketEvent(event: string, outcome: SocketOutcome, seconds: number): void {
    this.socketDuration.observe({ event, outcome }, seconds);
    if (outcome !== 'ok') this.socketErrors.inc({ event, outcome });
  }

  socketConnected(): void {
    this.socketConnections.inc();
  }

  socketDisconnected(): void {
    this.socketConnections.dec();
  }
}

/**
 * The matched route pattern, or "unmatched" for unknown paths, to keep label values few.
 * Nest answers unknown paths with a catch-all route (`/{*splat}`), which counts as unmatched.
 */
export function routeOf(req: Request): string {
  const route = (req as Request & { route?: { path?: string } }).route?.path;
  if (!route || route.includes('*')) return 'unmatched';
  return `${req.baseUrl ?? ''}${route}`;
}
