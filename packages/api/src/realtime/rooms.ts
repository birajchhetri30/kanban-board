// Socket.IO room names. A board's room holds every socket viewing that board; a user's room
// holds every socket (tab) of that user, so the server can reach one person directly.

const BOARD_PREFIX = 'board:';

export const boardRoom = (boardId: string) => `${BOARD_PREFIX}${boardId}`;
export const userRoom = (userId: string) => `user:${userId}`;

/** Board ids of the board rooms in a set of room names. */
export const boardIdsIn = (rooms: Iterable<string>): string[] =>
  [...rooms]
    .filter((r) => r.startsWith(BOARD_PREFIX))
    .map((r) => r.slice(BOARD_PREFIX.length));
