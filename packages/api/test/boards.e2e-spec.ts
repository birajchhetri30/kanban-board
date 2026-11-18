import type { BoardSummary, Member } from '@kanban/shared';
import {
  addMember,
  createBoard,
  createCard,
  createTestApp,
  getBoard,
  registerUser,
  resetDb,
  type TestContext,
} from './helpers.js';

describe('Boards and members (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(() => ctx.app.close());

  it('creates a board with the owner membership and three ordered columns', async () => {
    const alice = await registerUser(ctx, 'Alice');
    const board = await createBoard(ctx, alice, '  Sprint 1 ');

    expect(board).toMatchObject({ name: 'Sprint 1', role: 'owner' });
    expect(board.columns.map((c) => [c.name, c.position])).toEqual([
      ['To Do', 0],
      ['In Progress', 1],
      ['Done', 2],
    ]);
    expect(board.columns.every((c) => c.cards.length === 0)).toBe(true);
  });

  it('lists only the boards the user belongs to, with their role', async () => {
    const alice = await registerUser(ctx, 'Alice');
    const bob = await registerUser(ctx, 'Bob');
    const shared = await createBoard(ctx, alice, 'Shared');
    await createBoard(ctx, alice, 'Private');
    await addMember(ctx, alice, shared.id, bob, 'viewer');

    const res = await ctx.http().get('/boards').set(bob.auth).expect(200);
    expect((res.body as BoardSummary[]).map((b) => [b.name, b.role])).toEqual([
      ['Shared', 'viewer'],
    ]);

    const mine = await ctx.http().get('/boards').set(alice.auth).expect(200);
    expect(mine.body).toHaveLength(2);
  });

  it('returns cards in position order inside their columns', async () => {
    const alice = await registerUser(ctx, 'Alice');
    const board = await createBoard(ctx, alice);
    const [todo, doing] = board.columns;
    await createCard(ctx, alice, board.id, todo.id, 'first');
    await createCard(ctx, alice, board.id, doing.id, 'other column');
    await createCard(ctx, alice, board.id, todo.id, 'second');

    const detail = await getBoard(ctx, alice, board.id);
    expect(detail.columns[0].cards.map((c) => [c.title, c.position])).toEqual([
      ['first', 0],
      ['second', 1],
    ]);
    expect(detail.columns[1].cards.map((c) => c.title)).toEqual(['other column']);
  });

  it('lets the owner rename and delete the board (cascading to its data)', async () => {
    const alice = await registerUser(ctx, 'Alice');
    const board = await createBoard(ctx, alice);
    await createCard(ctx, alice, board.id, board.columns[0].id, 'card');

    const renamed = await ctx
      .http()
      .patch(`/boards/${board.id}`)
      .set(alice.auth)
      .send({ name: 'Renamed' })
      .expect(200);
    expect(renamed.body).toMatchObject({ name: 'Renamed', role: 'owner' });

    await ctx.http().delete(`/boards/${board.id}`).set(alice.auth).expect(204);
    await ctx.http().get(`/boards/${board.id}`).set(alice.auth).expect(404);
    expect(await ctx.db('columns').where({ board_id: board.id })).toHaveLength(0);
    expect(await ctx.db('cards')).toHaveLength(0);
    expect(await ctx.db('board_members').where({ board_id: board.id })).toHaveLength(0);
  });

  it('rejects an empty or too long board name', async () => {
    const alice = await registerUser(ctx, 'Alice');
    await ctx.http().post('/boards').set(alice.auth).send({ name: '   ' }).expect(400);
    await ctx
      .http()
      .post('/boards')
      .set(alice.auth)
      .send({ name: 'x'.repeat(101) })
      .expect(400);
  });

  it('returns 404 for a malformed or unknown board id', async () => {
    const alice = await registerUser(ctx, 'Alice');
    await ctx.http().get('/boards/not-a-uuid').set(alice.auth).expect(404);
    await ctx
      .http()
      .get('/boards/00000000-0000-4000-8000-000000000000')
      .set(alice.auth)
      .expect(404);
  });

  describe('members', () => {
    it('adds an existing user by email (editor by default) and lists members, owner first', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const bob = await registerUser(ctx, 'Bob');
      const carol = await registerUser(ctx, 'Carol');
      const board = await createBoard(ctx, alice);

      const added = await ctx
        .http()
        .post(`/boards/${board.id}/members`)
        .set(alice.auth)
        .send({ email: bob.user.email.toUpperCase() })
        .expect(201);
      expect(added.body).toEqual({ user: bob.user, role: 'editor' });
      await addMember(ctx, alice, board.id, carol, 'viewer');

      const res = await ctx
        .http()
        .get(`/boards/${board.id}/members`)
        .set(carol.auth)
        .expect(200);
      expect((res.body as Member[]).map((m) => [m.user.name, m.role])).toEqual([
        ['Alice', 'owner'],
        ['Bob', 'editor'],
        ['Carol', 'viewer'],
      ]);
    });

    it('rejects unknown emails (404), existing members (409) and the owner role (400)', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const bob = await registerUser(ctx, 'Bob');
      const board = await createBoard(ctx, alice);
      const add = (body: object) =>
        ctx.http().post(`/boards/${board.id}/members`).set(alice.auth).send(body);

      await add({ email: 'nobody@example.com' }).expect(404);
      await add({ email: bob.user.email }).expect(201);
      await add({ email: bob.user.email }).expect(409);
      await add({ email: alice.user.email }).expect(409);
      await add({ email: bob.user.email, role: 'owner' }).expect(400);
    });

    it('changes a member role and removes members', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const bob = await registerUser(ctx, 'Bob');
      const board = await createBoard(ctx, alice);
      await addMember(ctx, alice, board.id, bob, 'editor');
      const memberUrl = `/boards/${board.id}/members/${bob.user.id}`;

      const changed = await ctx
        .http()
        .patch(memberUrl)
        .set(alice.auth)
        .send({ role: 'viewer' })
        .expect(200);
      expect(changed.body).toEqual({ user: bob.user, role: 'viewer' });
      // The new role applies to Bob's very next request.
      await ctx
        .http()
        .post(`/boards/${board.id}/cards`)
        .set(bob.auth)
        .send({ columnId: board.columns[0].id, title: 'x' })
        .expect(403);

      await ctx.http().delete(memberUrl).set(alice.auth).expect(204);
      await ctx.http().get(`/boards/${board.id}`).set(bob.auth).expect(404);
      await ctx.http().delete(memberUrl).set(alice.auth).expect(404);
    });

    it('protects the owner and validates the role', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const bob = await registerUser(ctx, 'Bob');
      const board = await createBoard(ctx, alice);
      await addMember(ctx, alice, board.id, bob);
      const ownerUrl = `/boards/${board.id}/members/${alice.user.id}`;

      await ctx
        .http()
        .patch(ownerUrl)
        .set(alice.auth)
        .send({ role: 'viewer' })
        .expect(400);
      await ctx.http().delete(ownerUrl).set(alice.auth).expect(400);
      await ctx
        .http()
        .patch(`/boards/${board.id}/members/${bob.user.id}`)
        .set(alice.auth)
        .send({ role: 'owner' })
        .expect(400);
      await ctx
        .http()
        .patch(`/boards/${board.id}/members/not-a-uuid`)
        .set(alice.auth)
        .send({ role: 'viewer' })
        .expect(404);
    });

    it('allows only one owner per board, even if the code tried to add another', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const bob = await registerUser(ctx, 'Bob');
      const board = await createBoard(ctx, alice);
      await expect(
        ctx
          .db('board_members')
          .insert({ board_id: board.id, user_id: bob.user.id, role: 'owner' }),
      ).rejects.toThrow(/board_members_one_owner/);
    });
  });
});
