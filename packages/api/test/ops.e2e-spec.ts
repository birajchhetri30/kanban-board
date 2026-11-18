import {
  createBoard,
  createTestApp,
  registerUser,
  resetDb,
  type TestContext,
} from './helpers.js';
import { closeAll, connect, send } from './socket-helpers.js';

describe('Health and metrics (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterEach(() => {
    closeAll();
    vi.restoreAllMocks();
  });
  afterAll(() => ctx.app.close());

  const scrape = async () => (await ctx.http().get('/metrics').expect(200)).text;

  describe('/health', () => {
    it('is public and reports the database as up', async () => {
      const res = await ctx.http().get('/health').expect(200);
      expect(res.body).toMatchObject({
        status: 'ok',
        info: { database: { status: 'up' } },
      });
    });

    it('returns 503 with the reason when the database is unreachable', async () => {
      vi.spyOn(ctx.db, 'raw').mockRejectedValueOnce(
        new Error('connection refused') as never,
      );
      const res = await ctx.http().get('/health').expect(503);
      expect(res.body).toMatchObject({
        status: 'error',
        error: { database: { status: 'down', message: 'connection refused' } },
      });
    });
  });

  describe('/metrics', () => {
    it('is public and in Prometheus text format', async () => {
      const res = await ctx.http().get('/metrics').expect(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('process_cpu_user_seconds_total');
    });

    it('records request latency by route pattern, not by real URL', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const board = await createBoard(ctx, alice);
      const text = await scrape();
      expect(text).toMatch(
        /http_request_duration_seconds_count\{method="GET",route="\/boards\/:boardId",status="200"\} \d+/,
      );
      expect(text).not.toContain(board.id);
    });

    it('counts error responses', async () => {
      await ctx.http().get('/boards').expect(401);
      await ctx.http().get('/no-such-route').expect(404);
      const text = await scrape();
      expect(text).toMatch(
        /http_request_errors_total\{method="GET",route="\/boards",status="401"\} \d+/,
      );
      expect(text).toMatch(
        /http_request_errors_total\{method="GET",route="unmatched",status="404"\}/,
      );
    });

    it('records socket events, failures and open connections', async () => {
      const alice = await registerUser(ctx, 'Alice');
      const board = await createBoard(ctx, alice);
      const socket = await connect(ctx, alice.accessToken);
      await send(socket, 'joinBoard', { boardId: board.id });
      await send(socket, 'createCard', { boardId: 'nope' });

      const text = await scrape();
      expect(text).toMatch(
        /socket_event_duration_seconds_count\{event="joinBoard",outcome="ok"\} 1/,
      );
      expect(text).toMatch(
        /socket_event_errors_total\{event="createCard",outcome="rejected"\} 1/,
      );
      expect(text).toMatch(/socket_connections 1/);
    });
  });
});
