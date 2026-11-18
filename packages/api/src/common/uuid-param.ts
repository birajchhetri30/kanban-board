import { NotFoundException, ParseUUIDPipe } from '@nestjs/common';

/**
 * Validates an id route parameter. A malformed id can't match anything, so it is reported
 * as "not found" rather than as a validation error.
 */
export const uuidParam = (what: string) =>
  new ParseUUIDPipe({
    exceptionFactory: () => new NotFoundException(`${what} not found`),
  });
