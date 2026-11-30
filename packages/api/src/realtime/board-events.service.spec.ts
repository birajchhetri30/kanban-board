import { BoardEvents } from './board-events.service.js';
import { boardIdsIn, boardRoom, userRoom } from './rooms.js';
import type { BoardServer } from './types.js';

/** A fake Socket.IO server that records what was sent where. */
function fakeServer(
  socketsInRoom: { data: { user: { id: string; name: string } } }[] = [],
) {
  const sent: {
    room: string | string[];
    except?: string;
    event: string;
    payload: unknown;
  }[] = [];
  const left: { from: string; room: string }[] = [];
  const operator = (room: string | string[], except?: string) => ({
    except: (id: string) => operator(room, id),
    emit: (event: string, payload: unknown) => {
      sent.push({ room, except, event, payload });
      return true;
    },
  });
  const server = {
    to: (room: string | string[]) => operator(room),
    in: (room: string) => ({
      fetchSockets: async () => socketsInRoom,
      socketsLeave: (target: string) => left.push({ from: room, room: target }),
    }),
  } as unknown as BoardServer;
  return { server, sent, left };
}

const alice = { id: 'u1', name: 'Alice' };
const bob = { id: 'u2', name: 'Bob' };

describe('BoardEvents', () => {
  it('does nothing before the gateway attaches the server', async () => {
    const events = new BoardEvents();
    expect(() => events.toBoard('b1', 'cardDeleted', {} as never)).not.toThrow();
    expect(() => events.boardDeleted('b1', ['u1'])).not.toThrow();
    expect(() => events.boardRenamed('b1', 'New', ['u1'])).not.toThrow();
    await expect(events.presence('b1')).resolves.toEqual([]);
    await expect(events.accessChanged('u1', 'b1', null)).resolves.toBeUndefined();
  });

  it('broadcasts to the board room, optionally skipping the sender', () => {
    const { server, sent } = fakeServer();
    const events = new BoardEvents();
    events.attach(server);
    const payload = { cardId: 'c1', columnId: 'col', by: alice };

    events.toBoard('b1', 'cardDeleted', payload, 'socket-1');
    events.toBoard('b1', 'cardDeleted', payload);

    expect(sent).toEqual([
      { room: 'board:b1', except: 'socket-1', event: 'cardDeleted', payload },
      { room: 'board:b1', except: undefined, event: 'cardDeleted', payload },
    ]);
  });

  it('lists each viewer once, sorted by name, and can skip the broadcast', async () => {
    const sockets = [bob, alice, bob].map((user) => ({ data: { user } }));
    const { server, sent } = fakeServer(sockets);
    const events = new BoardEvents();
    events.attach(server);

    await expect(events.presence('b1', false)).resolves.toEqual([alice, bob]);
    expect(sent).toEqual([]);
    await events.presence('b1');
    expect(sent).toEqual([
      expect.objectContaining({
        event: 'presence',
        payload: { boardId: 'b1', users: [alice, bob] },
      }),
    ]);
  });

  it('accessChanged: tells the user; on removal also takes their sockets out of the room', async () => {
    const { server, sent, left } = fakeServer();
    const events = new BoardEvents();
    events.attach(server);

    await events.accessChanged('u2', 'b1', 'viewer');
    expect(sent).toEqual([
      expect.objectContaining({
        room: 'user:u2',
        event: 'accessChanged',
        payload: { boardId: 'b1', role: 'viewer' },
      }),
    ]);
    expect(left).toEqual([]);

    await events.accessChanged('u2', 'b1', null);
    expect(left).toEqual([{ from: 'user:u2', room: 'board:b1' }]);
    expect(sent.at(-1)).toMatchObject({ event: 'presence' }); // the others see them go
  });

  it('boardRenamed: tells every member and everyone viewing the board', () => {
    const { server, sent } = fakeServer();
    const events = new BoardEvents();
    events.attach(server);
    events.boardRenamed('b1', 'New name', ['u1', 'u2']);
    expect(sent).toEqual([
      expect.objectContaining({
        room: ['board:b1', 'user:u1', 'user:u2'],
        event: 'boardRenamed',
        payload: { boardId: 'b1', name: 'New name' },
      }),
    ]);
  });

  it('boardDeleted: tells every member and empties the room', () => {
    const { server, sent, left } = fakeServer();
    const events = new BoardEvents();
    events.attach(server);
    events.boardDeleted('b1', ['u1', 'u2']);
    expect(sent).toEqual([
      expect.objectContaining({
        room: ['board:b1', 'user:u1', 'user:u2'],
        event: 'accessChanged',
        payload: { boardId: 'b1', role: null },
      }),
    ]);
    expect(left).toEqual([{ from: 'board:b1', room: 'board:b1' }]);
  });
});

describe('rooms', () => {
  it('builds room names and finds board ids among them', () => {
    expect(boardRoom('b1')).toBe('board:b1');
    expect(userRoom('u1')).toBe('user:u1');
    expect(boardIdsIn(['socket-id', 'user:u1', 'board:b1', 'board:b2'])).toEqual([
      'b1',
      'b2',
    ]);
  });
});
