# Testing strategy

The goal is not just a coverage number. Each risk in the system has a test aimed at it,
and the tests run on every push in CI.

## 1. Test levels

| Level                     | Tool                                      | What it covers                                                                                                    | Runs against          |
| ------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------- |
| Backend unit              | Vitest                                    | Services, guards, the position calculation, DTO validation, the logger, error mapping. Dependencies are mocked    | Nothing external      |
| Backend API e2e           | Vitest + Supertest                        | Every REST endpoint: happy path, validation errors, `401` / `403` / `404`, permission matrix                      | Real Postgres test DB |
| Backend real-time e2e     | Vitest + `socket.io-client`               | The gateway with several real socket clients: handshake, rooms, acks, broadcasts, roles, concurrency              | Real Postgres test DB |
| Frontend unit / component | Vitest + React Testing Library            | Components, forms, the socket hook (with a fake socket), cache updates from events, read-only mode                | jsdom                 |
| End-to-end (browser)      | Playwright                                | 2–3 smoke tests of the real app with **two browser contexts** (two users at once)                                 | Full Docker stack     |
| Performance check         | Small Node script with `socket.io-client` | Latency and concurrency targets from [requirements.md §2](requirements.md#2-production-ready-in-measurable-terms) | Full Docker stack     |

The e2e tests use the separate `kanban_test` database from Phase 0. Migrations run before
the suite and tables are emptied between tests, so tests never depend on each other.

## 2. Real-time risks and the tests aimed at them

| #   | Risk                                                        | Test                                                                                                                                                                       | Level                                |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1   | Someone without a valid token connects                      | Connect with no token, a bad token, an expired token → `connect_error: UNAUTHENTICATED`                                                                                    | Real-time e2e                        |
| 2   | A user joins a board they aren't a member of                | `joinBoard` on another user's board → `NOT_FOUND`, and the socket receives none of that board's broadcasts                                                                 | Real-time e2e                        |
| 3   | A viewer changes a board                                    | Viewer sends each card event → `FORBIDDEN`, database unchanged, no broadcast                                                                                               | Real-time e2e                        |
| 4   | Events leak to other boards                                 | Clients on board A and board B. A change on A reaches only A's clients                                                                                                     | Real-time e2e                        |
| 5   | The sender applies its own change twice                     | Sender gets the ack but **not** the broadcast. Other clients get the broadcast exactly once                                                                                | Real-time e2e                        |
| 6   | Concurrent moves corrupt the order                          | Two clients send many moves in the same column at the same time. Afterwards positions are `0..n-1` with no duplicates, and both clients' applied state equals the database | Real-time e2e                        |
| 7   | Same-card conflict isn't predictable                        | Two clients move the same card at once. The final position is the one the server processed last, and both clients end up showing it                                        | Real-time e2e                        |
| 8   | A card moves to another board                               | `moveCard` with a column from another board → `VALIDATION_FAILED`                                                                                                          | Real-time e2e                        |
| 9   | A removed member keeps receiving updates                    | Owner removes Bob while he's connected → Bob gets `accessChanged: null` and no later broadcasts                                                                            | Real-time e2e                        |
| 10  | A role change doesn't apply until refresh                   | Owner makes Bob a viewer → Bob's next `moveCard` is `FORBIDDEN`, his UI goes read-only                                                                                     | Real-time e2e + component            |
| 11  | A malformed payload crashes the gateway                     | Missing fields, wrong types, extra fields → `VALIDATION_FAILED`, connection still open                                                                                     | Real-time e2e                        |
| 12  | Missed events leave a client out of date after a disconnect | Disconnect a client, make changes, reconnect → it rejoins, refetches and matches the database                                                                              | Component (fake socket) + Playwright |
| 13  | Optimistic moves aren't undone when the server rejects them | Fake socket returns an error ack → card goes back to its old place, error shown                                                                                            | Component                            |
| 14  | Users don't notice their change was overwritten             | Incoming `cardMoved` by another user for a card moved in the last 5 s → notice shown                                                                                       | Component                            |
| 15  | The broadcast is too slow under load                        | 50 clients on one board, measure p95 latency                                                                                                                               | Performance check                    |

## 3. Other functionality

| Area           | What is tested                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth           | Register (validation, duplicate email `409`, password stored hashed), log in (wrong password `401`, same message for unknown email), protected routes reject missing or bad tokens                                 |
| Boards         | Create makes the owner membership and three columns in one transaction. List shows only my boards. Rename and delete are owner-only, and every member is told (viewing the board or not). Delete cascades          |
| Cards (REST)   | Create, update, move, delete with validation and position renumbering                                                                                                                                              |
| Position logic | Unit tests for moves within a column, between columns, to the start, to the end, out of range, into an empty column                                                                                                |
| Members        | Add by email (unknown `404`, duplicate `409`), change role, remove. The owner can't be demoted or removed                                                                                                          |
| Permissions    | One e2e test per cell of the permission matrix in [requirements.md §3](requirements.md#3-roles-and-permissions), written as a table-driven test                                                                    |
| Logging        | Every log line parses as JSON. Request and event logs contain a `correlationId`. Passwords and tokens are never logged                                                                                             |
| Health         | `200` with the database up. `503` when the database check fails (mocked)                                                                                                                                           |
| Metrics        | `/metrics` exposes the latency histogram and the error counter, and they change after requests                                                                                                                     |
| Frontend       | Login and register forms (validation, error display), board list, board page rendering, drag-and-drop calling `moveCard`, read-only mode for viewers, members panel and board settings (rename, delete) for owners |

## 4. Browser end-to-end tests (Playwright)

1. **Two users, live update.** Alice and Bob open the same board in two browser
   contexts. Alice creates and moves a card. Bob sees both changes without reloading.
2. **Viewer is read-only.** Bob is a viewer: no add button, cards can't be dragged, and
   he still sees Alice's changes live.
3. **Recovery.** Bob goes offline, Alice makes a change, Bob comes back online and sees it.

## 5. Coverage gates and CI

- Backend: **≥ 90%** lines and branches (unit + e2e combined). Frontend: **≥ 80%**.
- The thresholds are set in each package's Vitest config, so the test command fails when
  coverage drops. CI runs that command.
- CI order: lint → typecheck → backend tests (with a Postgres service container) →
  frontend tests → build images. Images are pushed only from `main`.
- Generated or boot-only files (`main.ts`, migration files) are excluded from coverage,
  and the exclusions are listed in the config so they're visible.

## 6. Performance check

`node scripts/load-test.mjs`, run against the Docker stack:

1. Creates test users and one board, adds them as members, and creates 200 cards.
2. Opens 50 socket connections to the board, and 150 more on other boards as background
   load.
3. One client sends 200 moves, one after another. Every other client on the board records
   when each broadcast arrives. The latency is measured **from the moment the sender
   emits** (all clients run in one process, so they share a clock). That is stricter than
   the target, which starts when the server receives the event.
4. Prints p50 / p95 / p99 / max latency, checks that every client received every event,
   and times 50 `GET /boards/:id` requests on the 200-card board.

### Results (2026-11-18, one API container, Docker Desktop on a Windows laptop)

| Measure                                                    | Target       | Result                                                                    |
| ---------------------------------------------------------- | ------------ | ------------------------------------------------------------------------- |
| Broadcast latency, 50 clients on the board + 150 elsewhere | p95 < 250 ms | **p50 10.7 ms, p95 14.1 ms, p99 16.9 ms, max 21.9 ms** (9,800 deliveries) |
| Sender's acknowledgement round trip                        | (none)       | p95 14.8 ms                                                               |
| Every client received every event                          | all          | **49 / 49 clients received all 200 moves**                                |
| `GET /boards/:id` with 200 cards                           | p95 < 300 ms | **p50 6.6 ms, p95 8.8 ms**                                                |
| Recovery after an API restart                              | < 5 s        | About 3 s in the manual check (Socket.IO starts retrying after 1 s)       |

All targets are met with a wide margin. The numbers come from a single laptop, so they
show the design has headroom, not what a production network would add. They also confirm
the assumption in ADR 0004 that locking a whole board per change is fast enough at this
scale.

## 7. Manual demo checklist

Run before the presentation, from a clean clone: `docker compose up`, register two
users, share a board, move cards from both sides, change a role, remove a member, stop
and start the API container, check `/health` and `/metrics`, and look at the JSON logs
for one correlation id.
