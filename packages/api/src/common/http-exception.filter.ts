import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiError, ErrorCode } from '@kanban/shared';
import type { Request, Response } from 'express';

const CODES: Record<number, ErrorCode> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_FAILED',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHENTICATED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
};

export function errorCodeFor(status: number): ErrorCode {
  return CODES[status] ?? (status >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED');
}

/** Pulls a readable message out of an HttpException (validation errors come as a list). */
export function messageOf(exception: HttpException): string {
  const body = exception.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: string | string[] }).message;
  if (Array.isArray(message)) return message.join('; ');
  return message ?? exception.message;
}

/**
 * Turns every error into the same JSON shape: `{ statusCode, code, message, correlationId }`.
 * Unexpected errors are logged with their stack and returned as a generic 500, so internal
 * details never reach the client.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Something went wrong';
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = messageOf(exception);
    } else {
      this.logger.error(exception);
    }

    const body: ApiError = {
      statusCode: status,
      code: errorCodeFor(status),
      message,
      correlationId: String(req.id ?? ''),
    };
    res.status(status).json(body);
  }
}
