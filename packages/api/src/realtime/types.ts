import type { ClientToServerEvents, ServerToClientEvents } from '@kanban/shared';
import type { Server, Socket } from 'socket.io';
import type { AuthUser } from '../auth/token.service.js';

/** Data the server keeps on each socket. */
export interface SocketData {
  user: AuthUser;
  /** Boards the socket was in when it started disconnecting (for presence updates). */
  boardsOnDisconnect?: string[];
}

// Typed with the shared contract, so emitting a wrong event or payload is a compile error.
export type BoardServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
export type BoardSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;
