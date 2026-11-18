import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppConfig } from './config/app-config.service.js';
import { MetricsService } from './ops/metrics.service.js';
import { ConfiguredIoAdapter } from './realtime/socket-io.adapter.js';

/** App-level setup shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): INestApplication {
  const corsOrigin = app.get(AppConfig).get('CORS_ORIGIN');
  app.useLogger(app.get(Logger));
  app.use(app.get(MetricsService).httpMiddleware());
  app.enableCors({ origin: corsOrigin });
  app.useWebSocketAdapter(new ConfiguredIoAdapter(app, corsOrigin));
  app.enableShutdownHooks();
  return app;
}
