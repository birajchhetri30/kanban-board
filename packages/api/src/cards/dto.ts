import { LIMITS } from '@kanban/shared';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCardDto {
  @IsUUID('all', { message: 'columnId must be a valid id' })
  columnId: string;

  @Transform(trim)
  @IsString()
  @Length(1, LIMITS.cardTitleMax)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.cardDescriptionMax)
  description?: string;
}

/** At least one field must be present; the service checks that. */
export class UpdateCardDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, LIMITS.cardTitleMax)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMITS.cardDescriptionMax)
  description?: string;
}

export class MoveCardDto {
  @IsUUID('all', { message: 'toColumnId must be a valid id' })
  toColumnId: string;

  /** Where to put the card in the target column. Out-of-range values are clamped. */
  @IsInt()
  position: number;
}
