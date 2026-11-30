import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { BoardDetail, BoardSummary, Member, Role } from '@kanban/shared';
import { ROLES } from '@kanban/shared';
import { BoardRole, BoardRoleGuard, Roles } from '../access/roles.js';
import { CurrentUser } from '../auth/decorators.js';
import { uuidParam } from '../common/uuid-param.js';
import type { AuthUser } from '../auth/token.service.js';
import { BoardEvents } from '../realtime/board-events.service.js';
import { AddMemberDto, BoardNameDto, ChangeRoleDto } from './dto.js';
import { BoardsService } from './boards.service.js';
import { MembersService } from './members.service.js';

@Controller('boards')
@UseGuards(BoardRoleGuard)
export class BoardsController {
  constructor(
    private readonly boards: BoardsService,
    private readonly members: MembersService,
    private readonly events: BoardEvents,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<BoardSummary[]> {
    return this.boards.listForUser(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: BoardNameDto,
  ): Promise<BoardSummary> {
    return this.boards.create(user.id, dto.name);
  }

  @Get(':boardId')
  @Roles(...ROLES)
  get(@Param('boardId') boardId: string, @BoardRole() role: Role): Promise<BoardDetail> {
    return this.boards.getDetail(boardId, role);
  }

  @Patch(':boardId')
  @Roles('owner')
  async rename(
    @Param('boardId') boardId: string,
    @Body() dto: BoardNameDto,
    @BoardRole() role: Role,
  ): Promise<BoardSummary> {
    const board = await this.boards.rename(boardId, dto.name, role);
    // Open boards and board lists show the new name straight away.
    this.events.boardRenamed(boardId, board.name, await this.members.userIds(boardId));
    return board;
  }

  @Delete(':boardId')
  @Roles('owner')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('boardId') boardId: string): Promise<void> {
    // Read first: the memberships are deleted together with the board.
    const memberIds = await this.members.userIds(boardId);
    await this.boards.remove(boardId);
    // Every member is told, and everyone viewing it is taken out of its room.
    this.events.boardDeleted(boardId, memberIds);
  }

  @Get(':boardId/members')
  @Roles(...ROLES)
  listMembers(@Param('boardId') boardId: string): Promise<Member[]> {
    return this.members.list(boardId);
  }

  @Post(':boardId/members')
  @Roles('owner')
  async addMember(
    @Param('boardId') boardId: string,
    @Body() dto: AddMemberDto,
  ): Promise<Member> {
    const member = await this.members.add(boardId, dto.email, dto.role);
    // The board appears in their open board list straight away.
    await this.events.accessChanged(member.user.id, boardId, member.role);
    return member;
  }

  @Patch(':boardId/members/:userId')
  @Roles('owner')
  async changeRole(
    @Param('boardId') boardId: string,
    @Param('userId', uuidParam('Member')) userId: string,
    @Body() dto: ChangeRoleDto,
  ): Promise<Member> {
    const member = await this.members.changeRole(boardId, userId, dto.role);
    // Their open board switches to (or from) read-only straight away.
    await this.events.accessChanged(userId, boardId, dto.role);
    return member;
  }

  @Delete(':boardId/members/:userId')
  @Roles('owner')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @Param('boardId') boardId: string,
    @Param('userId', uuidParam('Member')) userId: string,
  ): Promise<void> {
    await this.members.remove(boardId, userId);
    // Their sockets leave the board room now, so they stop receiving its updates.
    await this.events.accessChanged(userId, boardId, null);
  }
}
