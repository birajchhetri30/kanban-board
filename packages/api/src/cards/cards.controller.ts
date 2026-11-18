import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { type Card, type CardMove, EDIT_ROLES } from '@kanban/shared';
import { BoardRoleGuard, Roles } from '../access/roles.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/token.service.js';
import { uuidParam } from '../common/uuid-param.js';
import { CardsService } from './cards.service.js';
import { CreateCardDto, MoveCardDto, UpdateCardDto } from './dto.js';

/** REST access to cards. The web client uses the WebSocket events; both share CardsService. */
@Controller('boards/:boardId/cards')
@UseGuards(BoardRoleGuard)
@Roles(...EDIT_ROLES)
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Post()
  create(
    @Param('boardId') boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCardDto,
  ): Promise<Card> {
    return this.cards.create(boardId, user, dto);
  }

  @Patch(':cardId')
  update(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
    @Body() dto: UpdateCardDto,
  ): Promise<Card> {
    return this.cards.update(boardId, cardId, dto);
  }

  @Post(':cardId/move')
  @HttpCode(HttpStatus.OK)
  move(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
    @Body() dto: MoveCardDto,
  ): Promise<CardMove> {
    return this.cards.move(boardId, cardId, dto);
  }

  @Delete(':cardId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
  ): Promise<void> {
    await this.cards.remove(boardId, cardId);
  }
}
