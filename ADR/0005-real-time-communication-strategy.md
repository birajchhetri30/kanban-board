# 0005. Real-time communication: WebSockets (Socket.IO) over long-polling and SSE

- **Status:** Accepted
- **Date:** 2026-11-19
- **Phase:** M1 (decision), M2 (implementation)

## Context

The core feature is live collaboration: when one member creates, moves, edits or deletes
a card, everyone else viewing the board must see it straight away. The targets in
[docs/requirements.md](../docs/requirements.md#2-production-ready-in-measurable-terms)
are a p95 under 250 ms from the server receiving a change to the other clients receiving
it, with 50 clients on one board.

What the traffic looks like:

- **Both directions.** Clients send changes (often several per second while dragging and
  dropping), and the server pushes other people's changes.
- **Mostly idle.** Long stretches with no changes, then bursts.
- **Scoped.** A change matters only to the people viewing that one board.
- **Access-checked.** Every change must be authenticated and authorized (owner, editor,
  viewer).

## Decision

Use **WebSockets through Socket.IO**, with NestJS gateways
(`@nestjs/websockets` + `@nestjs/platform-socket.io`).

- One persistent connection per browser tab, authenticated with the JWT during the
  handshake.
- Each board is a Socket.IO **room**: joining a board joins its room, and changes are
  broadcast to that room only.
- Client → server changes use Socket.IO **acknowledgements**, so each change gets a
  success or error reply (protocol: [docs/realtime-protocol.md](../docs/realtime-protocol.md)).
- The initial board state still comes from the REST API. The socket only carries changes.

## Alternatives considered

| Option                    | Pros                                                                                                                    | Cons                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Short polling (every N s) | Simplest; plain HTTP; works everywhere                                                                                  | Latency up to N seconds; most requests return nothing; 50 clients × 1 request/s is 3,000 wasted requests a minute for one board                |
| Long-polling              | Lower latency than polling; plain HTTP                                                                                  | A new request after every message; ordering and missed messages between requests must be handled by hand; changes still go over separate POSTs |
| Server-Sent Events (SSE)  | Native browser API; auto-reconnect; simple server → client push                                                         | **One direction only**: changes go over separate HTTP requests, so two channels to keep in step; no per-message reply; text only               |
| Raw WebSockets (`ws`)     | Full duplex, lowest overhead, standard protocol                                                                         | Rooms, acknowledgements, reconnects and heartbeats would all be written by hand                                                                |
| **Socket.IO** (chosen)    | Full duplex; rooms map to boards; acks give per-change replies; auto-reconnect with backoff; first-class NestJS support | Own protocol on top of WebSockets (needs the Socket.IO client); scaling past one server needs the Redis adapter + sticky sessions              |

## Consequences

- One channel carries changes in both directions, with a reply for each change and
  broadcasts scoped to a board.
- Connections are stateful: each server holds its sockets in memory. That's fine for the
  single API instance in scope. **The scaling path** (documented, not built) is the
  Socket.IO Redis adapter, so a broadcast on one server reaches sockets on the others,
  plus sticky sessions at the load balancer.
- A connection can drop at any time (Wi-Fi, laptop sleep, deploys). The client must
  rejoin and reload the board after reconnecting, because the server does not replay
  missed events.
- Authorization can't rely on the handshake alone: roles can change while a socket is
  open, so every event re-checks the sender's role in the database.
- Proxies must allow WebSocket upgrades. The nginx config in M5 needs the `Upgrade` and
  `Connection` headers.
