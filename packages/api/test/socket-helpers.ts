import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type {
  Ack,
  AckData,
  ClientPayloads,
  ClientToServerEvents,
  ServerPayloads,
  ServerToClientEvents,
} from '@kanban/shared';
import { io, type Socket } from 'socket.io-client';
import type { TestContext } from './helpers.js';

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const open: ClientSocket[] = [];

function urlOf(ctx: TestContext): string {
  const { port } = (
    ctx.app.getHttpServer() as unknown as Server
  ).address() as AddressInfo;
  return `http://localhost:${port}`;
}

/** Connects with a token. Resolves once connected, rejects with the connect_error. */
export function connect(ctx: TestContext, token?: string): Promise<ClientSocket> {
  const socket: ClientSocket = io(urlOf(ctx), {
    auth: token === undefined ? {} : { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  open.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => reject(error));
  });
}

/** Closes every socket opened by `connect` (call in afterEach). */
export function closeAll(): void {
  for (const socket of open.splice(0)) socket.disconnect();
}

/** Sends an event and waits for its acknowledgement. */
export function send<E extends keyof ClientPayloads>(
  socket: ClientSocket,
  event: E,
  payload: ClientPayloads[E] | unknown,
): Promise<Ack<AckData[E]>> {
  // Untyped on purpose: the tests also send malformed payloads.
  const timed = socket.timeout(3000) as unknown as {
    emitWithAck: (e: E, p: unknown) => Promise<Ack<AckData[E]>>;
  };
  return timed.emitWithAck(event, payload);
}

/** Like `send`, but fails the test unless the ack is ok, and returns its data. */
export async function sendOk<E extends keyof ClientPayloads>(
  socket: ClientSocket,
  event: E,
  payload: ClientPayloads[E],
): Promise<AckData[E]> {
  const ack = await send(socket, event, payload);
  if (!ack.ok) throw new Error(`${event} failed: ${ack.error.code} ${ack.error.message}`);
  return ack.data;
}

/** Records every server event a socket receives, in order. */
export function record(socket: ClientSocket) {
  const events: { event: keyof ServerPayloads; payload: unknown }[] = [];
  socket.onAny((event: keyof ServerPayloads, payload: unknown) => {
    events.push({ event, payload });
  });
  return {
    events,
    of: <E extends keyof ServerPayloads>(event: E) =>
      events.filter((e) => e.event === event).map((e) => e.payload as ServerPayloads[E]),
    clear: () => events.splice(0),
  };
}

/** Waits for the next `event` on the socket. */
export function next<E extends keyof ServerPayloads>(
  socket: ClientSocket,
  event: E,
  timeoutMs = 2000,
): Promise<ServerPayloads[E]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No ${event} within ${timeoutMs} ms`)),
      timeoutMs,
    );
    (socket.once as (e: E, cb: (p: ServerPayloads[E]) => void) => void)(
      event,
      (payload) => {
        clearTimeout(timer);
        resolve(payload);
      },
    );
  });
}

/** Gives in-flight broadcasts time to arrive (used to assert something did NOT arrive). */
export const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
