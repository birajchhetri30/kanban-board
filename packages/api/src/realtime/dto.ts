import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { IsUUID, validateSync } from 'class-validator';
import { CreateCardDto, MoveCardDto, UpdateCardDto } from '../cards/dto.js';

// Socket payloads reuse the REST DTOs and add the ids that REST carries in the URL.

export class BoardRefDto {
  @IsUUID('all', { message: 'boardId must be a valid id' })
  boardId: string;
}

export class CreateCardEventDto extends CreateCardDto {
  @IsUUID('all', { message: 'boardId must be a valid id' })
  boardId: string;
}

export class UpdateCardEventDto extends UpdateCardDto {
  @IsUUID('all', { message: 'boardId must be a valid id' })
  boardId: string;

  @IsUUID('all', { message: 'cardId must be a valid id' })
  cardId: string;
}

export class MoveCardEventDto extends MoveCardDto {
  @IsUUID('all', { message: 'boardId must be a valid id' })
  boardId: string;

  @IsUUID('all', { message: 'cardId must be a valid id' })
  cardId: string;
}

export class CardRefDto extends BoardRefDto {
  @IsUUID('all', { message: 'cardId must be a valid id' })
  cardId: string;
}

/**
 * Validates a socket payload with the same rules as the REST ValidationPipe: transforms it,
 * rejects unknown fields, and throws a 400-style error listing what's wrong.
 */
export function validatePayload<T extends object>(Dto: new () => T, payload: unknown): T {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new BadRequestException('The payload must be an object');
  }
  const dto = plainToInstance(Dto, payload);
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) {
    throw new BadRequestException(
      errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; '),
    );
  }
  return dto;
}
