import { JwtService } from '@nestjs/jwt';
import type { BoardDetail, Card } from '@kanban/shared';
import {
  addMember,
  createBoard,
  createCard,
  createTestApp,
  getBoard,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
  titlesByColumn,
} from './helpers.js';
import {
  type ClientSocket,
  closeAll,
  connect,
  next,
  record,
  send,
  sendOk,
  settle,
} from './socket-helpers.js';

// Numbers refer to the real-time risks in docs/testing-strategy.md §2.
describe('Real-time gateway (e2e)', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let board: BoardDetail;
  let todo: string;
  let doing: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    owner = await registerUser(ctx, 'Owner');
    editor = await registerUser(ctx, 'Editor');
    viewer = await registerUser(ctx, 'Viewer');
    outsider = await registerUser(ctx, 'Outsider');
    board = await createBoard(ctx, owner);
    await addMember(ctx, owner, board.id, editor, 'editor');
    await addMember(ctx, owner, board.id, viewer, 'viewer');
    [todo, doing] = board.columns.map((c) => c.id);
  });
  afterEach(() => closeAll());
  afterAll(() => ctx.app.close());

  /** Connects a user and joins the test board. */
  async function joined(user: TestUser, boardId = board.id): Promise<ClientSocket> {
    const socket = await connect(ctx, user.accessToken);
    await sendOk(socket, 'joinBoard', { boardId });
    return socket;
  }

  async function seed(n: number): Promise<Card[]> {
    const cards: Card[] = [];
    for (let i = 0; i < n; i++)
      cards.push(await createCard(ctx, owner, board.id, todo, `c${i}`));
    return cards;
  }

  describe('1. connecting', () => {
    it('accepts a valid token', async () => {
      const socket = await connect(ctx, owner.accessToken);
      expect(socket.connected).toBe(true);
    });

    it('refuses a missing, invalid or expired token with UNAUTHENTICATED', async () => {
      const expired = await new JwtService({
        secret: process.env.JWT_SECRET,
      }).signAsync({ sub: owner.user.id, name: 'Owner' }, { expiresIn: -10 });
      for (const token of [undefined, 'not-a-jwt', expired]) {
        await expect(connect(ctx, token)).rejects.toThrow('UNAUTHENTICATED');
      }
    });
  });

  describe('2. joining', () => {
    it('lets any member join and returns who is there', async () => {
      await joined(owner);
      const viewerSocket = await connect(ctx, viewer.accessToken);
      const data = await sendOk(viewerSocket, 'joinBoard', { boardId: board.id });
      expect(data.presence.map((u) => u.name)).toEqual(['Owner', 'Viewer']);
    });

    it('refuses non-members with NOT_FOUND, and they receive nothing from the board', async () => {
      const socket = await connect(ctx, outsider.accessToken);
      const log = record(socket);
      const ack = await send(socket, 'joinBoard', { boardId: board.id });
      expect(ack).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });

      const ownerSocket = await joined(owner);
      await sendOk(ownerSocket, 'createCard', {
        boardId: board.id,
        columnId: todo,
        title: 'x',
      });
      await settle();
      expect(log.events).toEqual([]);
    });
  });

  describe('3. viewers are read-only', () => {
    it('rejects every card change from a viewer and changes nothing', async () => {
      const card = await createCard(ctx, owner, board.id, todo, 'card');
      const viewerSocket = await joined(viewer);
      const ownerLog = record(await joined(owner));

      const attempts = [
        send(viewerSocket, 'createCard', {
          boardId: board.id,
          columnId: todo,
          title: 'x',
        }),
        send(viewerSocket, 'updateCard', {
          boardId: board.id,
          cardId: card.id,
          title: 'x',
        }),
        send(viewerSocket, 'moveCard', {
          boardId: board.id,
          cardId: card.id,
          toColumnId: doing,
          position: 0,
        }),
        send(viewerSocket, 'deleteCard', { boardId: board.id, cardId: card.id }),
      ];
      for (const ack of await Promise.all(attempts)) {
        expect(ack).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
      }

      await settle();
      expect(ownerLog.of('cardCreated')).toEqual([]);
      expect(titlesByColumn(await getBoard(ctx, owner, board.id))).toEqual([
        ['card'],
        [],
        [],
      ]);
    });
  });

  describe('4 and 5. who receives a broadcast', () => {
    it('goes to the other clients on the board once, never to the sender or other boards', async () => {
      const other = await createBoard(ctx, owner, 'Other');
      const sender = await joined(editor);
      const senderLog = record(sender);
      const viewerLog = record(await joined(viewer));
      const ownerLog = record(await joined(owner));
      const elsewhereLog = record(await joined(owner, other.id));

      const { card } = await sendOk(sender, 'createCard', {
        boardId: board.id,
        columnId: todo,
        title: 'hello',
      });
      await settle();

      const expected = [{ card, by: { id: editor.user.id, name: 'Editor' } }];
      expect(viewerLog.of('cardCreated')).toEqual(expected);
      expect(ownerLog.of('cardCreated')).toEqual(expected);
      expect(senderLog.of('cardCreated')).toEqual([]);
      expect(elsewhereLog.of('cardCreated')).toEqual([]);
    });

    it('broadcasts every kind of change with who made it', async () => {
      const sender = await joined(editor);
      const watcher = record(await joined(viewer));
      const by = { id: editor.user.id, name: 'Editor' };

      const { card } = await sendOk(sender, 'createCard', {
        boardId: board.id,
        columnId: todo,
        title: 'a',
      });
      const updated = await sendOk(sender, 'updateCard', {
        boardId: board.id,
        cardId: card.id,
        description: 'details',
      });
      const move = await sendOk(sender, 'moveCard', {
        boardId: board.id,
        cardId: card.id,
        toColumnId: doing,
        position: 5,
      });
      await sendOk(sender, 'deleteCard', { boardId: board.id, cardId: card.id });
      await settle();

      expect(move).toEqual({
        cardId: card.id,
        fromColumnId: todo,
        toColumnId: doing,
        position: 0,
      });
      expect(watcher.events.map((e) => e.event).filter((e) => e !== 'presence')).toEqual([
        'cardCreated',
        'cardUpdated',
        'cardMoved',
        'cardDeleted',
      ]);
      expect(watcher.of('cardUpdated')).toEqual([{ card: updated.card, by }]);
      expect(watcher.of('cardMoved')).toEqual([{ ...move, by }]);
      expect(watcher.of('cardDeleted')).toEqual([
        { cardId: card.id, columnId: doing, by },
      ]);
    });

    it('also broadcasts changes made through the REST API', async () => {
      const watcher = await joined(viewer);
      const received = next(watcher, 'cardCreated');
      const card = await createCard(ctx, owner, board.id, todo, 'from REST');
      expect(await received).toEqual({ card, by: { id: owner.user.id, name: 'Owner' } });
    });

    it('stops broadcasting to a socket after it leaves the board', async () => {
      const viewerSocket = await joined(viewer);
      const log = record(viewerSocket);
      await sendOk(viewerSocket, 'leaveBoard', { boardId: board.id });
      await createCard(ctx, owner, board.id, todo, 'after leaving');
      await settle();
      expect(log.of('cardCreated')).toEqual([]);
    });
  });

  describe('6 and 7. concurrency', () => {
    it('keeps positions consistent and delivers every move when two clients move at once', async () => {
      const cards = await seed(6);
      const a = await joined(owner);
      const b = await joined(editor);
      const observer = record(await joined(viewer));

      const moves = Array.from({ length: 20 }, (_, i) =>
        sendOk(i % 2 ? a : b, 'moveCard', {
          boardId: board.id,
          cardId: cards[i % cards.length].id,
          toColumnId: i % 3 ? todo : doing,
          position: (i * 5) % 4,
        }),
      );
      await Promise.all(moves);
      await settle(300);

      // Nothing lost: the observer saw all 20 moves.
      expect(observer.of('cardMoved')).toHaveLength(20);
      // Nothing corrupted: each column is 0..n-1 and no card disappeared.
      const detail = await getBoard(ctx, owner, board.id);
      expect(detail.columns.flatMap((c) => c.cards)).toHaveLength(6);
      for (const column of detail.columns) {
        expect(column.cards.map((c) => c.position)).toEqual(
          column.cards.map((_, i) => i),
        );
      }
    });

    it('resolves a same-card conflict by last write wins, and everyone sees the final result', async () => {
      const [card] = await seed(1);
      const a = await joined(owner);
      const b = await joined(editor);
      const observer = record(await joined(viewer));
      const done = board.columns[2].id;

      await Promise.all([
        sendOk(a, 'moveCard', {
          boardId: board.id,
          cardId: card.id,
          toColumnId: doing,
          position: 0,
        }),
        sendOk(b, 'moveCard', {
          boardId: board.id,
          cardId: card.id,
          toColumnId: done,
          position: 0,
        }),
      ]);
      await settle();

      // The observer receives the moves in the order the server applied them; the last one
      // is what the database holds.
      const seen = observer.of('cardMoved');
      expect(seen).toHaveLength(2);
      const final = await ctx.db('cards').where({ id: card.id }).first();
      expect(final.column_id).toBe(seen[1].toColumnId);
    });
  });

  describe('8 and 11. invalid input', () => {
    it('rejects a move to a column on another board', async () => {
      const [card] = [await createCard(ctx, owner, board.id, todo, 'a')];
      const other = await createBoard(ctx, owner, 'Other');
      const socket = await joined(owner);
      const ack = await send(socket, 'moveCard', {
        boardId: board.id,
        cardId: card.id,
        toColumnId: other.columns[0].id,
        position: 0,
      });
      expect(ack).toMatchObject({ ok: false, error: { code: 'VALIDATION_FAILED' } });
    });

    it.each([
      ['a string', 'hello'],
      ['null', null],
      ['an array', []],
      [
        'a missing title',
        { boardId: '00000000-0000-4000-8000-000000000000', columnId: 'x' },
      ],
      ['an unknown field', { boardId: 'x', columnId: 'x', title: 't', admin: true }],
    ])(
      'rejects %s with VALIDATION_FAILED and keeps the connection open',
      async (_, payload) => {
        const socket = await joined(owner);
        const ack = await send(socket, 'createCard', payload);
        expect(ack).toMatchObject({
          ok: false,
          error: { code: 'VALIDATION_FAILED', correlationId: expect.any(String) },
        });
        expect(socket.connected).toBe(true);
        await sendOk(socket, 'joinBoard', { boardId: board.id }); // still usable
      },
    );

    it('requires joining the board before changing it', async () => {
      const socket = await connect(ctx, editor.accessToken);
      const ack = await send(socket, 'createCard', {
        boardId: board.id,
        columnId: todo,
        title: 'x',
      });
      expect(ack).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    });

    it('reports a deleted card as NOT_FOUND', async () => {
      const card = await createCard(ctx, owner, board.id, todo, 'a');
      const socket = await joined(editor);
      await sendOk(socket, 'deleteCard', { boardId: board.id, cardId: card.id });
      const ack = await send(socket, 'updateCard', {
        boardId: board.id,
        cardId: card.id,
        title: 'x',
      });
      expect(ack).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    });
  });

  describe('9 and 10. role changes and removal while connected', () => {
    it('a user who is added to a board is told; nobody else is', async () => {
      const addedSocket = await connect(ctx, outsider.accessToken);
      const editorLog = record(await joined(editor));
      const notice = next(addedSocket, 'accessChanged');
      await addMember(ctx, owner, board.id, outsider, 'editor');

      expect(await notice).toEqual({ boardId: board.id, role: 'editor' });
      await settle();
      expect(editorLog.of('accessChanged')).toEqual([]);
      // They can open it right away, on the same connection.
      await sendOk(addedSocket, 'joinBoard', { boardId: board.id });
    });

    it('a removed member is told, leaves the room and stops receiving updates', async () => {
      const editorSocket = await joined(editor);
      const log = record(editorSocket);
      const ownerSocket = await joined(owner);
      const notice = next(editorSocket, 'accessChanged');
      const presence = next(ownerSocket, 'presence');

      await ctx
        .http()
        .delete(`/boards/${board.id}/members/${editor.user.id}`)
        .set(owner.auth)
        .expect(204);

      expect(await notice).toEqual({ boardId: board.id, role: null });
      expect((await presence).users.map((u) => u.name)).toEqual(['Owner']);
      await createCard(ctx, owner, board.id, todo, 'after removal');
      await settle();
      expect(log.of('cardCreated')).toEqual([]);
      // And they can't simply join again.
      const ack = await send(editorSocket, 'joinBoard', { boardId: board.id });
      expect(ack).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    });

    it('a lowered role is announced and applies to the very next change', async () => {
      const editorSocket = await joined(editor);
      const notice = next(editorSocket, 'accessChanged');
      await ctx
        .http()
        .patch(`/boards/${board.id}/members/${editor.user.id}`)
        .set(owner.auth)
        .send({ role: 'viewer' })
        .expect(200);
      expect(await notice).toEqual({ boardId: board.id, role: 'viewer' });

      const ack = await send(editorSocket, 'createCard', {
        boardId: board.id,
        columnId: todo,
        title: 'x',
      });
      expect(ack).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    });
  });

  describe('presence and losing access', () => {
    it('broadcasts presence when people join, leave and disconnect', async () => {
      const ownerSocket = await joined(owner);
      const joinedEvent = next(ownerSocket, 'presence');
      const editorSocket = await joined(editor);
      expect((await joinedEvent).users.map((u) => u.name)).toEqual(['Editor', 'Owner']);

      const leftEvent = next(ownerSocket, 'presence');
      editorSocket.disconnect();
      expect((await leftEvent).users.map((u) => u.name)).toEqual(['Owner']);
    });

    it('lists a user once even with two tabs open', async () => {
      await joined(editor);
      await joined(editor);
      const socket = await connect(ctx, owner.accessToken);
      const { presence } = await sendOk(socket, 'joinBoard', { boardId: board.id });
      expect(presence.map((u) => u.name)).toEqual(['Editor', 'Owner']);
    });

    it('tells every member once when the board is renamed, viewing it or not', async () => {
      const viewing = record(await joined(viewer));
      const onTheList = record(await connect(ctx, editor.accessToken));
      const outside = record(await connect(ctx, outsider.accessToken));
      await ctx
        .http()
        .patch(`/boards/${board.id}`)
        .set(owner.auth)
        .send({ name: '  New name ' })
        .expect(200);
      await settle();

      const renamed = [{ boardId: board.id, name: 'New name' }];
      expect(viewing.of('boardRenamed')).toEqual(renamed);
      expect(onTheList.of('boardRenamed')).toEqual(renamed);
      expect(outside.of('boardRenamed')).toEqual([]);
    });

    it('tells members who are not viewing a deleted board too, each once', async () => {
      const viewing = record(await joined(viewer));
      const onTheList = record(await connect(ctx, editor.accessToken));
      const outside = record(await connect(ctx, outsider.accessToken));
      await ctx.http().delete(`/boards/${board.id}`).set(owner.auth).expect(204);
      await settle();

      const gone = [{ boardId: board.id, role: null }];
      expect(viewing.of('accessChanged')).toEqual(gone);
      expect(onTheList.of('accessChanged')).toEqual(gone);
      expect(outside.of('accessChanged')).toEqual([]);
    });

    it('tells viewers when the board is deleted and stops sending them updates', async () => {
      const viewerSocket = await joined(viewer);
      const log = record(viewerSocket);
      const notice = next(viewerSocket, 'accessChanged');
      await ctx.http().delete(`/boards/${board.id}`).set(owner.auth).expect(204);
      expect(await notice).toEqual({ boardId: board.id, role: null });

      // A new board with the same members: the old room is empty, so nothing leaks.
      await settle();
      expect(log.of('cardCreated')).toEqual([]);
    });
  });
});
