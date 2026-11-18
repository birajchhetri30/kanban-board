import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from '../config/app-config.service.js';

export const CORRELATION_HEADER = 'x-correlation-id';

/**
 * Reuses a correlation id sent by the caller (if it looks sane) or makes a new one. It is
 * returned in the response header so a client can quote it when reporting a problem.
 */
export function correlationIdFor(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers[CORRELATION_HEADER];
  const id =
    typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming)
      ? incoming
      : randomUUID();
  res.setHeader(CORRELATION_HEADER, id);
  return id;
}

/** Where log lines go: stdout in the app, a capture stream in tests. */
export const LOG_STREAM = Symbol('LOG_STREAM');

@Global()
@Module({
  providers: [{ provide: LOG_STREAM, useValue: process.stdout }],
  exports: [LOG_STREAM],
})
export class LogStreamModule {}

/**
 * Structured JSON logging with pino. Every log line written while handling a request
 * carries that request's `correlationId` (nestjs-pino keeps it in AsyncLocalStorage).
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [LogStreamModule],
      inject: [AppConfig, LOG_STREAM],
      useFactory: (config: AppConfig, stream: NodeJS.WritableStream) => ({
        pinoHttp: [
          {
            level: config.get('LOG_LEVEL'),
            genReqId: correlationIdFor,
            // Bound to every log line written while handling the request.
            customProps: (req) => ({ correlationId: req.id }),
            customLogLevel: (_req, res, err) =>
              err || res.statusCode >= 500
                ? 'error'
                : res.statusCode >= 400
                  ? 'warn'
                  : 'info',
            // Keep request logs small and never log credentials.
            serializers: {
              req: (req: { method: string; url: string }) => ({
                method: req.method,
                url: req.url,
              }),
              res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
            },
            redact: ['req.headers.authorization', '*.password', '*.accessToken'],
            base: { service: 'kanban-api' },
          },
          stream,
        ],
      }),
    }),
  ],
})
export class LoggingModule {}
