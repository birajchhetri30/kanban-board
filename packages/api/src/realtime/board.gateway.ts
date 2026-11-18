import { randomUUID } from 'node:crypto';
import { ForbiddenException, HttpException } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import {
  type Ack,
  type AckData,
  type ClientEvent,
  EDIT_ROLES,
  ROLES,
  UNAUTHENTICATED,
} from '@kanban/shared';
import { PinoLogger } from 'nestjs-pino';
import { BoardAccessService } from '../access/board-access.service.js';
import { type AuthUser, TokenService } from '../auth/token.service.js';
import { CardsService } from '../cards/cards.service.js';
import { errorCodeFor, messageOf } from '../common/http-exception.filter.js';
import { MetricsService, type SocketOutcome } from '../ops/metrics.service.js';
import { BoardEvents } from './board-events.service.js';
import {
  BoardRefDto,
  CardRefDto,
  CreateCardEventDto,
  MoveCardEventDto,
  UpdateCardEventDto,
  validatePayload,
} from './dto.js';
import { boardIdsIn, boardRoom, userRoom } from './rooms.js';
import type { BoardServer, BoardSocket } from './types.js';

/**
 * The real-time API (docs/realtime-protocol.md).
 *
 * - Connecting needs a valid JWT in the handshake (`auth.token`).
 * - Every event is validated, authorized against the database, and acknowledged with
 *   `{ ok: true, data }` or `{ ok: false, error }`. A failed event changes nothing and never
 *   closes the connection.
 * - Changes are broadcast to the board's room, except to the sender (who has the ack).
 */
@WebSocketGateway()
export class BoardGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  constructor(
    private readonly tokens: TokenService,
    private readonly access: BoardAccessService,
    private readonly cards: CardsService,
    private readonly events: BoardEvents,
    private readonly metrics: MetricsService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(BoardGateway.name);
  }

  afterInit(server: BoardServer): void {
    this.events.attach(server);
    // Runs before a connection is accepted: no valid token, no socket.
    server.use((socket, next) => {
      const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
      this.tokens
        .verify(token)
        .then((user) => {
          if (!user) return next(new Error(UNAUTHENTICATED));
          socket.data.user = user;
          next();
        })
        .catch(next);
    });
  }

  async handleConnection(socket: BoardSocket): Promise<void> {
    this.metrics.socketConnected();
    await socket.join(userRoom(socket.data.user.id));
    // Rooms are already empty by the time 'disconnect' fires, so remember them now.
    socket.once('disconnecting', () => {
      socket.data.boardsOnDisconnect = boardIdsIn(socket.rooms);
    });
    this.logger.info(
      { userId: socket.data.user.id, socketId: socket.id },
      'socket connected',
    );
  }

  async handleDisconnect(socket: BoardSocket): Promise<void> {
    this.metrics.socketDisconnected();
    this.logger.info(
      { userId: socket.data.user?.id, socketId: socket.id },
      'socket disconnected',
    );
    for (const boardId of socket.data.boardsOnDisconnect ?? []) {
      await this.events.presence(boardId);
    }
  }

  @SubscribeMessage('joinBoard')
  joinBoard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(
      socket,
      'joinBoard',
      BoardRefDto,
      payload,
      async ({ boardId }, user) => {
        await this.access.requireRole(boardId, user.id, ROLES);
        await socket.join(boardRoom(boardId));
        return { presence: await this.events.presence(boardId) };
      },
    );
  }

  @SubscribeMessage('leaveBoard')
  leaveBoard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(socket, 'leaveBoard', BoardRefDto, payload, async ({ boardId }) => {
      if (socket.rooms.has(boardRoom(boardId))) {
        await socket.leave(boardRoom(boardId));
        await this.events.presence(boardId);
      }
      return {};
    });
  }

  @SubscribeMessage('createCard')
  createCard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(
      socket,
      'createCard',
      CreateCardEventDto,
      payload,
      async (dto, user) => {
        await this.requireEditor(socket, dto.boardId, user);
        const card = await this.cards.create(dto.boardId, user, dto);
        this.events.toBoard(dto.boardId, 'cardCreated', { card, by: user }, socket.id);
        return { card };
      },
    );
  }

  @SubscribeMessage('moveCard')
  moveCard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(socket, 'moveCard', MoveCardEventDto, payload, async (dto, user) => {
      await this.requireEditor(socket, dto.boardId, user);
      const move = await this.cards.move(dto.boardId, dto.cardId, dto);
      this.events.toBoard(dto.boardId, 'cardMoved', { ...move, by: user }, socket.id);
      return move;
    });
  }

  @SubscribeMessage('updateCard')
  updateCard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(
      socket,
      'updateCard',
      UpdateCardEventDto,
      payload,
      async (dto, user) => {
        await this.requireEditor(socket, dto.boardId, user);
        const card = await this.cards.update(dto.boardId, dto.cardId, dto);
        this.events.toBoard(dto.boardId, 'cardUpdated', { card, by: user }, socket.id);
        return { card };
      },
    );
  }

  @SubscribeMessage('deleteCard')
  deleteCard(@ConnectedSocket() socket: BoardSocket, @MessageBody() payload: unknown) {
    return this.run(socket, 'deleteCard', CardRefDto, payload, async (dto, user) => {
      await this.requireEditor(socket, dto.boardId, user);
      const { columnId } = await this.cards.remove(dto.boardId, dto.cardId);
      this.events.toBoard(
        dto.boardId,
        'cardDeleted',
        { cardId: dto.cardId, columnId, by: user },
        socket.id,
      );
      return { cardId: dto.cardId };
    });
  }

  /**
   * Card changes need: a joined board (so the sender also gets later broadcasts) and an
   * editor or owner role, read from the database now, not when the socket joined.
   */
  private async requireEditor(socket: BoardSocket, boardId: string, user: AuthUser) {
    await this.access.requireRole(boardId, user.id, EDIT_ROLES);
    if (!socket.rooms.has(boardRoom(boardId))) {
      throw new ForbiddenException('Join the board before changing it');
    }
  }

  /**
   * Runs one event: gives it a correlation id that every log line inside carries,
   * validates the payload, and turns the result or error into the ack envelope.
   */
  private run<E extends ClientEvent, D extends object>(
    socket: BoardSocket,
    event: E,
    Dto: new () => D,
    payload: unknown,
    handler: (dto: D, user: AuthUser) => Promise<AckData[E]>,
  ): Promise<Ack<AckData[E]>> {
    const correlationId = randomUUID();
    const user = socket.data.user;
    return this.logger.runInContext(
      async (): Promise<Ack<AckData[E]>> => {
        const started = performance.now();
        const durationMs = () => Math.round(performance.now() - started);
        const record = (outcome: SocketOutcome) =>
          this.metrics.recordSocketEvent(
            event,
            outcome,
            (performance.now() - started) / 1000,
          );
        try {
          const data = await handler(validatePayload(Dto, payload), user);
          record('ok');
          this.logger.info({ durationMs: durationMs() }, 'socket event handled');
          return { ok: true, data };
        } catch (error) {
          const status = error instanceof HttpException ? error.getStatus() : 500;
          const code = errorCodeFor(status);
          record(code === 'INTERNAL' ? 'error' : 'rejected');
          if (code === 'INTERNAL') {
            this.logger.error(
              { err: error, durationMs: durationMs() },
              'socket event failed',
            );
          } else {
            this.logger.warn({ code, durationMs: durationMs() }, 'socket event rejected');
          }
          const message =
            error instanceof HttpException ? messageOf(error) : 'Something went wrong';
          return { ok: false, error: { code, message, correlationId } };
        }
      },
      { bindings: { correlationId, event, userId: user.id, socketId: socket.id } },
    );
  }
}
