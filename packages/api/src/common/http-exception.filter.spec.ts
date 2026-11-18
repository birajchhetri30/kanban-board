import {
  type ArgumentsHost,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { errorCodeFor, HttpExceptionFilter } from './http-exception.filter.js';

function hostWith(reqId?: string) {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ id: reqId }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it.each([
    [new BadRequestException('bad'), 400, 'VALIDATION_FAILED'],
    [new UnauthorizedException('no'), 401, 'UNAUTHENTICATED'],
    [new ForbiddenException('no'), 403, 'FORBIDDEN'],
    [new NotFoundException('gone'), 404, 'NOT_FOUND'],
    [new ConflictException('dupe'), 409, 'CONFLICT'],
  ])('maps %s to %i %s', (exception, statusCode, code) => {
    const { host, status, json } = hostWith('abc-123');
    filter.catch(exception, host);
    expect(status).toHaveBeenCalledWith(statusCode);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode, code, correlationId: 'abc-123' }),
    );
  });

  it('joins validation messages into one string', () => {
    const { host, json } = hostWith();
    filter.catch(new BadRequestException(['name is too long', 'email is invalid']), host);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'name is too long; email is invalid',
        correlationId: '',
      }),
    );
  });

  it('uses a plain string response as the message', () => {
    const { host, json } = hostWith();
    filter.catch(new HttpException('Teapot', 418), host);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Teapot' }));
  });

  it('falls back to the exception message when the body has none', () => {
    const { host, json } = hostWith();
    filter.catch(new HttpException({ error: 'x' }, 422), host);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'VALIDATION_FAILED', message: expect.any(String) }),
    );
  });

  it('hides unexpected errors behind a generic 500 and logs them', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { host, status, json } = hostWith('id');
    filter.catch(new Error('database password is hunter2'), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'INTERNAL', message: 'Something went wrong' }),
    );
    expect(log).toHaveBeenCalled();
  });
});

describe('errorCodeFor', () => {
  it('treats unknown 5xx as INTERNAL and unknown 4xx as VALIDATION_FAILED', () => {
    expect(errorCodeFor(503)).toBe('INTERNAL');
    expect(errorCodeFor(422)).toBe('VALIDATION_FAILED');
  });
});
