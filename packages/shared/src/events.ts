// The WebSocket contract (docs/realtime-protocol.md). Defined once here so the server and
// the client can never disagree on an event name or payload shape.
import type { Card, CardMove, ErrorCode, Role, UserRef } from './domain.js';

/** Events the client sends to the server. */
export const CLIENT_EVENTS = {
  joinBoard: 'joinBoard',
  leaveBoard: 'leaveBoard',
  createCard: 'createCard',
  moveCard: 'moveCard',
  updateCard: 'updateCard',
  deleteCard: 'deleteCard',
} as const;

/** Events the server sends to clients. */
export const SERVER_EVENTS = {
  cardCreated: 'cardCreated',
  cardMoved: 'cardMoved',
  cardUpdated: 'cardUpdated',
  cardDeleted: 'cardDeleted',
  presence: 'presence',
  accessChanged: 'accessChanged',
  boardRenamed: 'boardRenamed',
} as const;

/** Union of all client event names: 'joinBoard' | 'leaveBoard' | ... */
export type ClientEvent = (typeof CLIENT_EVENTS)[keyof typeof CLIENT_EVENTS];

/** Union of all server event names: 'cardCreated' | 'cardMoved' | ... */
export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];

/** The message sent with a refused connection (`connect_error`). */
export const UNAUTHENTICATED = 'UNAUTHENTICATED';

// ---------- Client → server ----------

export interface ClientPayloads {
  joinBoard: { boardId: string };
  leaveBoard: { boardId: string };
  createCard: { boardId: string; columnId: string; title: string; description?: string };
  moveCard: { boardId: string; cardId: string; toColumnId: string; position: number };
  updateCard: { boardId: string; cardId: string; title?: string; description?: string };
  deleteCard: { boardId: string; cardId: string };
}

/** What the acknowledgement carries when an event succeeds. */
export interface AckData {
  joinBoard: { presence: UserRef[] };
  leaveBoard: Record<string, never>;
  createCard: { card: Card };
  moveCard: CardMove;
  updateCard: { card: Card };
  deleteCard: { cardId: string };
}

/** Every client event is acknowledged with this envelope. */
export type Ack<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; correlationId: string } };

// ---------- Server → client ----------

export interface ServerPayloads {
  cardCreated: { card: Card; by: UserRef };
  cardMoved: CardMove & { by: UserRef };
  cardUpdated: { card: Card; by: UserRef };
  cardDeleted: { cardId: string; columnId: string; by: UserRef };
  presence: { boardId: string; users: UserRef[] };
  /** Added or role changed (`role` set), or access lost (`role: null`: removed or board deleted). */
  accessChanged: { boardId: string; role: Role | null };
  boardRenamed: { boardId: string; name: string };
}

// ---------- Typed maps for Socket.IO generics ----------

export type ClientToServerEvents = {
  [E in keyof ClientPayloads]: (
    payload: ClientPayloads[E],
    ack: (response: Ack<AckData[E]>) => void,
  ) => void;
};

export type ServerToClientEvents = {
  [E in keyof ServerPayloads]: (payload: ServerPayloads[E]) => void;
};
