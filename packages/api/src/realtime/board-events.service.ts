import { Global, Injectable, Module } from '@nestjs/common';
import type { Role, ServerPayloads, UserRef } from '@kanban/shared';
import { boardRoom, userRoom } from './rooms.js';
import type { BoardServer } from './types.js';

/**
 * Sends server → client events. Used by the gateway and by the REST controllers, so a
 * change made through either path reaches everyone viewing the board.
 *
 * It has no dependencies of its own (the gateway hands it the Socket.IO server at start-up),
 * which lets controllers use it without depending on the gateway.
 */
@Injectable()
export class BoardEvents {
  private server?: BoardServer;

  attach(server: BoardServer): void {
    this.server = server;
  }

  /** Broadcasts to everyone viewing the board, except the socket that made the change. */
  toBoard<E extends keyof ServerPayloads>(
    boardId: string,
    event: E,
    payload: ServerPayloads[E],
    exceptSocketId?: string,
  ): void {
    if (!this.server) return;
    const room = this.server.to(boardRoom(boardId));
    const target = exceptSocketId ? room.except(exceptSocketId) : room;
    // The cast keeps one generic method instead of one per event; the payload type is
    // still checked against the event name by the signature above.
    (target.emit as (e: E, p: ServerPayloads[E]) => boolean)(event, payload);
  }

  /** Who is viewing the board right now (one entry per user, even with several tabs). */
  async presence(boardId: string, broadcast = true): Promise<UserRef[]> {
    if (!this.server) return [];
    const sockets = await this.server.in(boardRoom(boardId)).fetchSockets();
    const users = new Map<string, UserRef>();
    for (const socket of sockets) users.set(socket.data.user.id, socket.data.user);
    const list = [...users.values()].toSorted((a, b) => a.name.localeCompare(b.name));
    if (broadcast)
      this.server.to(boardRoom(boardId)).emit('presence', { boardId, users: list });
    return list;
  }

  /**
   * Tells one user they were added or their role changed. With `role: null` (removed from the board) their
   * sockets are also taken out of the board's room, so they stop receiving its updates.
   */
  async accessChanged(userId: string, boardId: string, role: Role | null): Promise<void> {
    if (!this.server) return;
    this.server.to(userRoom(userId)).emit('accessChanged', { boardId, role });
    if (role === null) {
      this.server.in(userRoom(userId)).socketsLeave(boardRoom(boardId));
      await this.presence(boardId);
    }
  }

  /** Tells every member the new name, on the board itself or anywhere else in the app. */
  boardRenamed(boardId: string, name: string, memberIds: string[]): void {
    if (!this.server) return;
    this.server
      .to(this.memberRooms(boardId, memberIds))
      .emit('boardRenamed', { boardId, name });
  }

  /**
   * The board is gone: tell every member (those viewing it leave, open board lists drop
   * it) and empty its room. `memberIds` must be read before the delete, which removes
   * the memberships too.
   */
  boardDeleted(boardId: string, memberIds: string[]): void {
    if (!this.server) return;
    const room = boardRoom(boardId);
    this.server
      .to(this.memberRooms(boardId, memberIds))
      .emit('accessChanged', { boardId, role: null });
    this.server.in(room).socketsLeave(room);
  }

  /**
   * Each member's personal room plus the board's room. A socket in several of them gets
   * the event once. The list is never empty: Socket.IO would then send to everyone.
   */
  private memberRooms(boardId: string, memberIds: string[]): string[] {
    return [boardRoom(boardId), ...memberIds.map(userRoom)];
  }
}

/** Global, so controllers in any module can broadcast without importing the gateway. */
@Global()
@Module({ providers: [BoardEvents], exports: [BoardEvents] })
export class BoardEventsModule {}
