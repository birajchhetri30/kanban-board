import type { Ack, AckData, ClientPayloads, ServerPayloads } from '@kanban/shared';
import type { AppSocket } from '../socket/SocketContext';

type Listener = (...args: unknown[]) => void;
type Responder<E extends keyof ClientPayloads> = (
  payload: ClientPayloads[E],
) => Ack<AckData[E]> | 'timeout';

const defaults: { [E in keyof ClientPayloads]?: AckData[E] } = {
  joinBoard: { presence: [] },
  leaveBoard: {},
};

/**
 * Stands in for a Socket.IO client in tests. The test plays the server: it decides how
 * each event is acknowledged (`respond`), pushes server events (`serverEmit`), and can drop
 * and restore the connection.
 */
export class FakeSocket {
  connected = true;
  readonly sent: { event: string; payload: unknown }[] = [];
  private listeners = new Map<string, Set<Listener>>();
  private responders = new Map<string, Responder<keyof ClientPayloads>>();

  asSocket(): AppSocket {
    return this as unknown as AppSocket;
  }

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, payload: unknown, ack?: (response: unknown) => void) {
    void this.emitWithAck(event as keyof ClientPayloads, payload as never).then(
      (r) => ack?.(r),
      () => undefined,
    );
    return this;
  }

  async emitWithAck<E extends keyof ClientPayloads>(
    event: E,
    payload: ClientPayloads[E],
  ) {
    this.sent.push({ event, payload });
    const responder = this.responders.get(event) as Responder<E> | undefined;
    const response = responder
      ? responder(payload)
      : ({ ok: true, data: defaults[event] ?? {} } as Ack<AckData[E]>);
    if (response === 'timeout') throw new Error('operation has timed out');
    return response;
  }

  timeout(_ms: number) {
    return { emitWithAck: this.emitWithAck.bind(this) };
  }

  connect() {
    if (!this.connected) this.reconnect();
    return this;
  }

  disconnect() {
    this.connected = false;
    return this;
  }

  // ---------- test controls ----------

  respond<E extends keyof ClientPayloads>(event: E, responder: Responder<E>) {
    this.responders.set(event, responder as unknown as Responder<keyof ClientPayloads>);
  }

  serverEmit<E extends keyof ServerPayloads>(event: E, payload: ServerPayloads[E]) {
    this.fire(event, payload);
  }

  drop() {
    this.connected = false;
    this.fire('disconnect', 'transport close');
  }

  reconnect() {
    this.connected = true;
    this.fire('connect');
  }

  failToConnect(message: string) {
    this.connected = false;
    this.fire('connect_error', new Error(message));
  }

  sentEvents(event: string) {
    return this.sent.filter((s) => s.event === event).map((s) => s.payload);
  }

  private fire(event: string, ...args: unknown[]) {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
  }
}
