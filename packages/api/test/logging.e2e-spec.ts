import { PassThrough } from 'node:stream';
import type { TestContext } from './helpers.js';

// The config is read when the app modules are first imported, and the other e2e suites
// run with logging silenced. So: raise the level first, then import (each test file gets
// fresh modules).
process.env.LOG_LEVEL = 'info';
const { createBoard, createTestApp, registerUser, resetDb } =
  await import('./helpers.js');
const { closeAll, connect, send } = await import('./socket-helpers.js');

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

/** Requirement 4: every log line is JSON, and request / event logs carry a correlationId. */
describe('Structured logging (e2e)', () => {
  let ctx: TestContext;
  const lines: string[] = [];

  beforeAll(async () => {
    const stream = new PassThrough();
    stream.on('data', (chunk: Buffer) => {
      lines.push(...chunk.toString().split('\n').filter(Boolean));
    });
    ctx = await createTestApp({ logStream: stream });
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    lines.length = 0;
  });
  afterEach(() => closeAll());
  afterAll(async () => {
    await ctx.app.close();
  });

  const parsed = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

  it('writes one JSON object per line, with the request correlation id', async () => {
    await ctx.http().get('/boards').set('x-correlation-id', 'trace-me-123').expect(401);
    await settle();
    const logs = parsed(); // throws if any line is not JSON
    const request = logs.find((l) => l.msg === 'request completed');
    expect(request).toMatchObject({
      correlationId: 'trace-me-123',
      service: 'kanban-api',
      req: { method: 'GET', url: '/boards' },
      res: { statusCode: 401 },
    });
  });

  it('never logs passwords or tokens', async () => {
    const user = await registerUser(ctx, 'Secret');
    await ctx.http().get('/boards').set(user.auth).expect(200);
    await settle();
    const text = lines.join('\n');
    expect(text).not.toContain('password123');
    expect(text).not.toContain(user.accessToken);
  });

  it('gives each socket event its own correlation id', async () => {
    const user = await registerUser(ctx, 'Sock');
    const board = await createBoard(ctx, user);
    const socket = await connect(ctx, user.accessToken);
    const ack = await send(socket, 'createCard', {
      boardId: board.id,
      title: 'no column',
    });
    expect(ack.ok).toBe(false);
    await settle();

    const event = parsed().find((l) => l.msg === 'socket event rejected');
    expect(event).toMatchObject({
      event: 'createCard',
      userId: user.user.id,
      code: 'VALIDATION_FAILED',
      correlationId: ack.ok ? undefined : ack.error.correlationId,
    });
  });
});
