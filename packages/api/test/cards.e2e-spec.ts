import type { BoardDetail, Card, CardMove } from '@kanban/shared';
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

describe('Cards (e2e)', () => {
  let ctx: TestContext;
  let alice: TestUser;
  let board: BoardDetail;
  let todo: string;
  let doing: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    alice = await registerUser(ctx, 'Alice');
    board = await createBoard(ctx, alice);
    [todo, doing] = board.columns.map((c) => c.id);
  });
  afterAll(() => ctx.app.close());

  const cardsUrl = (path = '') => `/boards/${board.id}/cards${path}`;
  const move = (cardId: string, toColumnId: string, position: number) =>
    ctx
      .http()
      .post(cardsUrl(`/${cardId}/move`))
      .set(alice.auth)
      .send({ toColumnId, position });
  const titles = async () => titlesByColumn(await getBoard(ctx, alice, board.id));

  /** Creates cards a, b, c, ... in the To Do column. */
  async function seed(...names: string[]): Promise<Record<string, Card>> {
    const cards: Record<string, Card> = {};
    for (const name of names)
      cards[name] = await createCard(ctx, alice, board.id, todo, name);
    return cards;
  }

  describe('create', () => {
    it('adds cards at the end of the column', async () => {
      await seed('a', 'b');
      const res = await ctx
        .http()
        .post(cardsUrl())
        .set(alice.auth)
        .send({ columnId: todo, title: ' c ', description: 'details' })
        .expect(201);
      expect(res.body).toMatchObject({
        title: 'c',
        description: 'details',
        position: 2,
        columnId: todo,
      });
      expect(await titles()).toEqual([['a', 'b', 'c'], [], []]);
    });

    it('rejects a column from another board', async () => {
      const other = await createBoard(ctx, alice, 'Other');
      const res = await ctx
        .http()
        .post(cardsUrl())
        .set(alice.auth)
        .send({ columnId: other.columns[0].id, title: 'x' })
        .expect(400);
      expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('validates title and description lengths', async () => {
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- reads per-test state
      const post = (body: object) =>
        ctx.http().post(cardsUrl()).set(alice.auth).send(body);
      await post({ columnId: todo, title: '' }).expect(400);
      await post({ columnId: todo, title: 'x'.repeat(201) }).expect(400);
      await post({ columnId: todo, title: 'ok', description: 'x'.repeat(2001) }).expect(
        400,
      );
      await post({ columnId: 'nope', title: 'ok' }).expect(400);
    });
  });

  describe('creator', () => {
    it('records who added each card and keeps it through edits by others', async () => {
      const bob = await registerUser(ctx, 'Bob');
      await addMember(ctx, alice, board.id, bob);
      const mine = await createCard(ctx, alice, board.id, todo, 'mine');
      const theirs = await createCard(ctx, bob, board.id, todo, 'theirs');
      const aliceRef = { id: alice.user.id, name: 'Alice' };
      const bobRef = { id: bob.user.id, name: 'Bob' };
      expect(mine.createdBy).toEqual(aliceRef);
      expect(theirs.createdBy).toEqual(bobRef);

      // Bob edits Alice's card: she is still the creator.
      const edited = await ctx
        .http()
        .patch(cardsUrl(`/${mine.id}`))
        .set(bob.auth)
        .send({ title: 'edited by bob' })
        .expect(200);
      expect((edited.body as Card).createdBy).toEqual(aliceRef);

      const loaded = await getBoard(ctx, alice, board.id);
      expect(loaded.columns[0].cards.map((c) => c.createdBy)).toEqual([aliceRef, bobRef]);
    });

    it('is null once the creator account no longer exists', async () => {
      const { a } = await seed('a');
      // There is no endpoint to delete an account; deleting one makes the foreign key
      // set created_by to null, which is what this simulates.
      await ctx.db('cards').where({ id: a.id }).update({ created_by: null });
      const loaded = await getBoard(ctx, alice, board.id);
      expect(loaded.columns[0].cards[0].createdBy).toBeNull();
    });
  });

  describe('update', () => {
    it('updates the title and/or description and bumps updatedAt', async () => {
      const { a } = await seed('a');
      const res = await ctx
        .http()
        .patch(cardsUrl(`/${a.id}`))
        .set(alice.auth)
        .send({ description: 'new details' })
        .expect(200);
      expect(res.body).toMatchObject({ title: 'a', description: 'new details' });
      expect(new Date((res.body as Card).updatedAt).getTime()).toBeGreaterThanOrEqual(
        new Date(a.updatedAt).getTime(),
      );

      await ctx
        .http()
        .patch(cardsUrl(`/${a.id}`))
        .set(alice.auth)
        .send({ title: 'renamed' })
        .expect(200);
      expect(await titles()).toEqual([['renamed'], [], []]);
    });

    it('requires at least one field', async () => {
      const { a } = await seed('a');
      await ctx
        .http()
        .patch(cardsUrl(`/${a.id}`))
        .set(alice.auth)
        .send({})
        .expect(400);
    });

    it('returns 404 for a card on another board or a malformed id', async () => {
      const other = await createBoard(ctx, alice, 'Other');
      const foreign = await createCard(
        ctx,
        alice,
        other.id,
        other.columns[0].id,
        'foreign',
      );
      await ctx
        .http()
        .patch(cardsUrl(`/${foreign.id}`))
        .set(alice.auth)
        .send({ title: 'x' })
        .expect(404);
      await ctx
        .http()
        .patch(cardsUrl('/nope'))
        .set(alice.auth)
        .send({ title: 'x' })
        .expect(404);
    });
  });

  describe('move', () => {
    it('moves a card down within a column', async () => {
      const { a } = await seed('a', 'b', 'c', 'd');
      const res = await move(a.id, todo, 2).expect(200);
      expect(res.body as CardMove).toEqual({
        cardId: a.id,
        fromColumnId: todo,
        toColumnId: todo,
        position: 2,
      });
      expect(await titles()).toEqual([['b', 'c', 'a', 'd'], [], []]);
    });

    it('moves a card up within a column', async () => {
      const { d } = await seed('a', 'b', 'c', 'd');
      await move(d.id, todo, 1).expect(200);
      expect(await titles()).toEqual([['a', 'd', 'b', 'c'], [], []]);
    });

    it('does nothing when moved to the same place', async () => {
      const { b } = await seed('a', 'b', 'c');
      await move(b.id, todo, 1).expect(200);
      expect(await titles()).toEqual([['a', 'b', 'c'], [], []]);
    });

    it('moves a card to another column, closing and opening gaps', async () => {
      const { b } = await seed('a', 'b', 'c');
      const x = await createCard(ctx, alice, board.id, doing, 'x');
      await createCard(ctx, alice, board.id, doing, 'y');

      await move(b.id, doing, 1).expect(200);
      expect(await titles()).toEqual([['a', 'c'], ['x', 'b', 'y'], []]);

      await move(x.id, todo, 0).expect(200);
      expect(await titles()).toEqual([['x', 'a', 'c'], ['b', 'y'], []]);
    });

    it('moves into an empty column and clamps out-of-range positions', async () => {
      const { a, b } = await seed('a', 'b', 'c');
      const done = board.columns[2].id;
      const res = await move(a.id, done, 99).expect(200);
      expect((res.body as CardMove).position).toBe(0);

      await move(b.id, todo, -5).expect(200);
      await move(b.id, todo, 99).expect(200);
      expect(await titles()).toEqual([['c', 'b'], [], ['a']]);
    });

    it('rejects a target column from another board', async () => {
      const { a } = await seed('a');
      const other = await createBoard(ctx, alice, 'Other');
      await move(a.id, other.columns[0].id, 0).expect(400);
    });

    it('returns 404 for an unknown card', async () => {
      await move('00000000-0000-4000-8000-000000000000', todo, 0).expect(404);
    });

    it('keeps positions 0..n-1 with no duplicates under concurrent moves', async () => {
      const cards = await seed('a', 'b', 'c', 'd', 'e', 'f');
      const ids = Object.values(cards).map((c) => c.id);
      const columns = [todo, doing];

      // 30 moves fired at once: random cards, random columns, random positions.
      await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          move(ids[i % ids.length], columns[i % 2], (i * 7) % 5).expect(200),
        ),
      );

      const detail = await getBoard(ctx, alice, board.id);
      const all = detail.columns.flatMap((c) => c.cards);
      expect(all).toHaveLength(6);
      for (const column of detail.columns) {
        expect(column.cards.map((c) => c.position)).toEqual(
          column.cards.map((_, i) => i),
        );
      }
    });
  });

  describe('delete', () => {
    it('deletes a card and closes the gap', async () => {
      const { b } = await seed('a', 'b', 'c');
      await ctx
        .http()
        .delete(cardsUrl(`/${b.id}`))
        .set(alice.auth)
        .expect(204);
      const detail = await getBoard(ctx, alice, board.id);
      expect(detail.columns[0].cards.map((c) => [c.title, c.position])).toEqual([
        ['a', 0],
        ['c', 1],
      ]);
    });

    it('returns 404 when the card is already gone', async () => {
      const { a } = await seed('a');
      await ctx
        .http()
        .delete(cardsUrl(`/${a.id}`))
        .set(alice.auth)
        .expect(204);
      await ctx
        .http()
        .delete(cardsUrl(`/${a.id}`))
        .set(alice.auth)
        .expect(404);
    });
  });

  it('the database rejects duplicate positions even if code tried to write one', async () => {
    const { a } = await seed('a', 'b');
    await expect(
      ctx.db('cards').where({ id: a.id }).update({ position: 1 }),
    ).rejects.toThrow(/cards_column_position_unique/);
  });
});
