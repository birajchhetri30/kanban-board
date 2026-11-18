import type { BoardDetail, Card } from '@kanban/shared';
import {
  addMember,
  createBoard,
  createCard,
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
  type TestUser,
} from './helpers.js';

/**
 * The permission matrix from docs/requirements.md §3, one row per action. Every role
 * (plus a non-member) tries every action against a fresh board.
 */
type Who = 'owner' | 'editor' | 'viewer' | 'outsider';

interface World {
  users: Record<Who, TestUser>;
  board: BoardDetail;
  card: Card;
  newcomer: TestUser;
}

type Action = (ctx: TestContext, w: World, who: Who) => Promise<{ status: number }>;

const as = (ctx: TestContext, w: World, who: Who) => ({
  get: (url: string) => ctx.http().get(url).set(w.users[who].auth),
  post: (url: string, body: object = {}) =>
    ctx.http().post(url).set(w.users[who].auth).send(body),
  patch: (url: string, body: object) =>
    ctx.http().patch(url).set(w.users[who].auth).send(body),
  delete: (url: string) => ctx.http().delete(url).set(w.users[who].auth),
});

const actions: Record<string, Action> = {
  'open the board': (ctx, w, who) => as(ctx, w, who).get(`/boards/${w.board.id}`),
  'list members': (ctx, w, who) => as(ctx, w, who).get(`/boards/${w.board.id}/members`),
  'create a card': (ctx, w, who) =>
    as(ctx, w, who).post(`/boards/${w.board.id}/cards`, {
      columnId: w.board.columns[0].id,
      title: 'new',
    }),
  'edit a card': (ctx, w, who) =>
    as(ctx, w, who).patch(`/boards/${w.board.id}/cards/${w.card.id}`, {
      title: 'edited',
    }),
  'move a card': (ctx, w, who) =>
    as(ctx, w, who).post(`/boards/${w.board.id}/cards/${w.card.id}/move`, {
      toColumnId: w.board.columns[1].id,
      position: 0,
    }),
  'delete a card': (ctx, w, who) =>
    as(ctx, w, who).delete(`/boards/${w.board.id}/cards/${w.card.id}`),
  'rename the board': (ctx, w, who) =>
    as(ctx, w, who).patch(`/boards/${w.board.id}`, { name: 'renamed' }),
  'add a member': (ctx, w, who) =>
    as(ctx, w, who).post(`/boards/${w.board.id}/members`, {
      email: w.newcomer.user.email,
    }),
  'delete the board': (ctx, w, who) => as(ctx, w, who).delete(`/boards/${w.board.id}`),
  'change a role': (ctx, w, who) =>
    as(ctx, w, who).patch(`/boards/${w.board.id}/members/${w.users.viewer.user.id}`, {
      role: 'editor',
    }),
  'remove a member': (ctx, w, who) =>
    as(ctx, w, who).delete(`/boards/${w.board.id}/members/${w.users.viewer.user.id}`),
};

// Expected status per role. 404 for outsiders: the API never confirms the board exists.
const matrix: [string, Record<Who, number>][] = [
  ['open the board', { owner: 200, editor: 200, viewer: 200, outsider: 404 }],
  ['list members', { owner: 200, editor: 200, viewer: 200, outsider: 404 }],
  ['create a card', { owner: 201, editor: 201, viewer: 403, outsider: 404 }],
  ['edit a card', { owner: 200, editor: 200, viewer: 403, outsider: 404 }],
  ['move a card', { owner: 200, editor: 200, viewer: 403, outsider: 404 }],
  ['delete a card', { owner: 204, editor: 204, viewer: 403, outsider: 404 }],
  ['rename the board', { owner: 200, editor: 403, viewer: 403, outsider: 404 }],
  ['add a member', { owner: 201, editor: 403, viewer: 403, outsider: 404 }],
  ['delete the board', { owner: 204, editor: 403, viewer: 403, outsider: 404 }],
  ['change a role', { owner: 200, editor: 403, viewer: 403, outsider: 404 }],
  ['remove a member', { owner: 204, editor: 403, viewer: 403, outsider: 404 }],
];

const cases = matrix.flatMap(([action, expected]) =>
  (Object.keys(expected) as Who[]).map((who) => [action, who, expected[who]] as const),
);

describe('Permission matrix (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(() => ctx.app.close());

  async function buildWorld(): Promise<World> {
    await resetDb(ctx.db);
    const users = {
      owner: await registerUser(ctx, 'Owner'),
      editor: await registerUser(ctx, 'Editor'),
      viewer: await registerUser(ctx, 'Viewer'),
      outsider: await registerUser(ctx, 'Outsider'),
    };
    const newcomer = await registerUser(ctx, 'Newcomer');
    const board = await createBoard(ctx, users.owner);
    await addMember(ctx, users.owner, board.id, users.editor, 'editor');
    await addMember(ctx, users.owner, board.id, users.viewer, 'viewer');
    const card = await createCard(
      ctx,
      users.owner,
      board.id,
      board.columns[0].id,
      'card',
    );
    return { users, board, card, newcomer };
  }

  it.each(cases)('%s as %s → %i', async (action, who, expected) => {
    const world = await buildWorld();
    const res = await actions[action](ctx, world, who);
    expect(res.status).toBe(expected);
  });

  it('a forbidden change leaves the database untouched', async () => {
    const world = await buildWorld();
    await actions['edit a card'](ctx, world, 'viewer');
    const card = await ctx.db('cards').where({ id: world.card.id }).first();
    expect(card.title).toBe('card');
  });
});
