import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppConfig } from './config/app-config.service.js';

/** App-level setup shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): INestApplication {
  app.useLogger(app.get(Logger));
  app.enableCors({ origin: app.get(AppConfig).get('CORS_ORIGIN') });
  app.enableShutdownHooks();
  return app;
}
