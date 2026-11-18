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
import { BoardEvents } from '../realtime/board-events.service.js';
import { CardsService } from './cards.service.js';
import { CreateCardDto, MoveCardDto, UpdateCardDto } from './dto.js';

/**
 * REST access to cards. The web client uses the WebSocket events; both share CardsService,
 * and changes made here are broadcast to the board's room just like socket changes.
 */
@Controller('boards/:boardId/cards')
@UseGuards(BoardRoleGuard)
@Roles(...EDIT_ROLES)
export class CardsController {
  constructor(
    private readonly cards: CardsService,
    private readonly events: BoardEvents,
  ) {}

  @Post()
  async create(
    @Param('boardId') boardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCardDto,
  ): Promise<Card> {
    const card = await this.cards.create(boardId, user, dto);
    this.events.toBoard(boardId, 'cardCreated', { card, by: user });
    return card;
  }

  @Patch(':cardId')
  async update(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateCardDto,
  ): Promise<Card> {
    const card = await this.cards.update(boardId, cardId, dto);
    this.events.toBoard(boardId, 'cardUpdated', { card, by: user });
    return card;
  }

  @Post(':cardId/move')
  @HttpCode(HttpStatus.OK)
  async move(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: MoveCardDto,
  ): Promise<CardMove> {
    const move = await this.cards.move(boardId, cardId, dto);
    this.events.toBoard(boardId, 'cardMoved', { ...move, by: user });
    return move;
  }

  @Delete(':cardId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('boardId') boardId: string,
    @Param('cardId', uuidParam('Card')) cardId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    const { columnId } = await this.cards.remove(boardId, cardId);
    this.events.toBoard(boardId, 'cardDeleted', { cardId, columnId, by: user });
  }
}
