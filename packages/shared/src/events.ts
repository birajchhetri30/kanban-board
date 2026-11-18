// WebSocket event names (see section 5 of capstone-kanban-brief.md).
// Defined once here so the server and the client can never disagree on a name.
// Payload types are added in Phase 3, when the gateway is built.

/** Events the client sends to the server. */
export const CLIENT_EVENTS = {
  joinBoard: 'joinBoard',
  leaveBoard: 'leaveBoard',
  createCard: 'createCard',
  moveCard: 'moveCard',
  updateCard: 'updateCard',
  deleteCard: 'deleteCard',
} as const;

/** Events the server broadcasts to everyone in a board room. */
export const SERVER_EVENTS = {
  cardCreated: 'cardCreated',
  cardMoved: 'cardMoved',
  cardUpdated: 'cardUpdated',
  cardDeleted: 'cardDeleted',
  presence: 'presence',
} as const;

/** Union of all client event names: 'joinBoard' | 'leaveBoard' | ... */
export type ClientEvent = (typeof CLIENT_EVENTS)[keyof typeof CLIENT_EVENTS];

/** Union of all server event names: 'cardCreated' | 'cardMoved' | ... */
export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];
