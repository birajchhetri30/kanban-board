import type { BoardSummary } from '@kanban/shared';
import { DEMO_PASSWORD, seed } from '../src/database/seed.js';
import { createTestApp, getBoard, resetDb, type TestContext } from './helpers.js';

describe('Demo seed (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(() => ctx.app.close());

  const login = async (email: string) => {
    const res = await ctx
      .http()
      .post('/auth/login')
      .send({ email, password: DEMO_PASSWORD })
      .expect(200);
    const token = (res.body as { accessToken: string }).accessToken;
    return { auth: { Authorization: `Bearer ${token}` } };
  };

  it('creates three users with different roles on one board, only once', async () => {
    await expect(seed(ctx.db)).resolves.toBe(true);
    await expect(seed(ctx.db)).resolves.toBe(false);

    const carol = await login('carol@demo.test');
    const boards = (await ctx.http().get('/boards').set(carol.auth).expect(200))
      .body as BoardSummary[];
    expect(boards.map((b) => [b.name, b.role])).toEqual([['Capstone launch', 'viewer']]);

    const alice = await login('alice@demo.test');
    const board = await getBoard(ctx, { ...alice } as never, boards[0].id);
    expect(board.role).toBe('owner');
    expect(board.columns.map((c) => c.cards.length)).toEqual([3, 2, 3]);
  });
});
