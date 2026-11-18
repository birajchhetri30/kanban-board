import { LIMITS } from '@kanban/shared';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Length } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class BoardNameDto {
  @Transform(trim)
  @IsString()
  @Length(1, LIMITS.boardNameMax)
  name: string;
}

export class AddMemberDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'email must be a valid email address' })
  email: string;

  /** Owners can't be added: a board has exactly one owner, its creator. */
  @IsOptional()
  @IsIn(['editor', 'viewer'])
  role: 'editor' | 'viewer' = 'editor';
}

export class ChangeRoleDto {
  @IsIn(['editor', 'viewer'], { message: 'role must be editor or viewer' })
  role: 'editor' | 'viewer';
}
