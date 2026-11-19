// Domain types shared by the API (response shapes) and the client (what it receives).
// See docs/requirements.md and docs/data-model.md.

/** A member's role on one board. */
export type Role = 'owner' | 'editor' | 'viewer';

export const ROLES: readonly Role[] = ['owner', 'editor', 'viewer'];

/** Roles that may change cards. */
export const EDIT_ROLES: readonly Role[] = ['owner', 'editor'];

/** The smallest description of a user, used in broadcasts and presence. */
export interface UserRef {
  id: string;
  name: string;
}

export interface User extends UserRef {
  email: string;
}

export interface Card {
  id: string;
  columnId: string;
  title: string;
  description: string;
  /** 0-based position inside its column. Positions in a column are always 0..n-1. */
  position: number;
  /** Who added the card; null if that account has since been deleted. */
  createdBy: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface Column {
  id: string;
  name: string;
  position: number;
  cards: Card[];
}

/** A board as it appears in "my boards". */
export interface BoardSummary {
  id: string;
  name: string;
  /** The caller's role on this board. */
  role: Role;
  createdAt: string;
  updatedAt: string;
}

/** A board with its columns and cards, in order. */
export interface BoardDetail extends BoardSummary {
  columns: Column[];
}

export interface Member {
  user: User;
  role: Role;
}

/** Returned by register and login. */
export interface AuthResponse {
  accessToken: string;
  user: User;
}

/** Result of moving a card (REST response and socket ack). */
export interface CardMove {
  cardId: string;
  fromColumnId: string;
  toColumnId: string;
  position: number;
}

/** Machine-readable error codes, the same for REST and WebSocket errors. */
export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'CONFLICT'
  | 'INTERNAL';

/** The body of every REST error response. */
export interface ApiError {
  statusCode: number;
  code: ErrorCode;
  message: string;
  correlationId: string;
}

/** Validation limits, shared so the client can validate before sending. */
export const LIMITS = {
  nameMax: 50,
  passwordMin: 8,
  passwordMax: 72,
  boardNameMax: 100,
  cardTitleMax: 200,
  cardDescriptionMax: 2000,
} as const;
