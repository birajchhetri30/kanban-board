import type { PinoLogger } from 'nestjs-pino';
import type { BoardAccessService } from '../access/board-access.service.js';
import type { TokenService } from '../auth/token.service.js';
import type { CardsService } from '../cards/cards.service.js';
import type { MetricsService } from '../ops/metrics.service.js';
import type { BoardEvents } from './board-events.service.js';
import { BoardGateway } from './board.gateway.js';
import type { BoardServer, BoardSocket } from './types.js';

const BOARD = '6b1f0b6e-1c1a-4a7e-9a39-0d1c2b3a4f5e';
const COLUMN = '7c2f0b6e-1c1a-4a7e-9a39-0d1c2b3a4f5e';

// Most gateway behaviour is covered end to end in test/realtime.e2e-spec.ts. These unit
// tests cover what's hard to trigger with a real database: unexpected errors and the
// handshake middleware's failure path.
function setup() {
  const logger = {
    setContext: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    runInContext: <T>(fn: () => T) => fn(),
  };
  const tokens = { verify: vi.fn() };
  const access = { requireRole: vi.fn().mockResolvedValue('owner') };
  const cards = { create: vi.fn() };
  const events = { attach: vi.fn(), toBoard: vi.fn(), presence: vi.fn() };
  const metrics = { recordSocketEvent: vi.fn() };
  const gateway = new BoardGateway(
    tokens as unknown as TokenService,
    access as unknown as BoardAccessService,
    cards as unknown as CardsService,
    events as unknown as BoardEvents,
    metrics as unknown as MetricsService,
    logger as unknown as PinoLogger,
  );
  const socket = {
    id: 's1',
    data: { user: { id: 'u1', name: 'Alice' } },
    rooms: new Set([`board:${BOARD}`]),
  } as unknown as BoardSocket;
  return { gateway, tokens, cards, logger, socket, metrics };
}

function middlewareOf(gateway: BoardGateway) {
  let middleware!: (socket: unknown, next: (err?: Error) => void) => void;
  const server = {
    use: (fn: typeof middleware) => (middleware = fn),
  } as unknown as BoardServer;
  gateway.afterInit(server);
  return middleware;
}

describe('BoardGateway', () => {
  it('hides unexpected errors behind INTERNAL and logs them', async () => {
    const { gateway, cards, logger, socket, metrics } = setup();
    cards.create.mockRejectedValue(new Error('db password is hunter2'));

    const ack = await gateway.createCard(socket, {
      boardId: BOARD,
      columnId: COLUMN,
      title: 'x',
    });

    expect(ack).toEqual({
      ok: false,
      error: {
        code: 'INTERNAL',
        message: 'Something went wrong',
        correlationId: expect.any(String),
      },
    });
    expect(logger.error).toHaveBeenCalled();
    expect(metrics.recordSocketEvent).toHaveBeenCalledWith(
      'createCard',
      'error',
      expect.any(Number),
    );
  });

  describe('handshake middleware', () => {
    it('passes token verification errors to Socket.IO', async () => {
      const { gateway, tokens } = setup();
      tokens.verify.mockRejectedValue(new Error('boom'));
      const next = vi.fn();
      middlewareOf(gateway)({ handshake: {}, data: {} }, next);
      await vi.waitFor(() => expect(next).toHaveBeenCalledWith(new Error('boom')));
    });

    it('attaches the user for a valid token', async () => {
      const { gateway, tokens } = setup();
      tokens.verify.mockResolvedValue({ id: 'u1', name: 'Alice' });
      const socket = {
        handshake: { auth: { token: 't' } },
        data: {} as { user?: unknown },
      };
      const next = vi.fn();
      middlewareOf(gateway)(socket, next);
      await vi.waitFor(() => expect(next).toHaveBeenCalledWith());
      expect(socket.data.user).toEqual({ id: 'u1', name: 'Alice' });
    });
  });
});
