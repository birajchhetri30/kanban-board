# Capstone Project Brief — Collaborative Real-Time Kanban Board

> **Purpose of this file:** A build brief to start the
> Days 41–44 capstone. It replaces the default "real-time chat app" (suggested in the fullstack course's repo) with a
> **collaborative Kanban board** while keeping the exact same technical spine and the
> eight non-negotiable production requirements. Functionality is secondary to quality,
> architecture, and operational readiness.
>
> **After the design review:** the business rules, data model, real-time protocol,
> testing strategy and plan were refined in [`docs/`](docs). Where they differ from this
> brief (e.g. no `boards.owner_id`, fixed columns, an extra `accessChanged` event),
> `docs/requirements.md` wins.

---

## 1. One-line summary

A multi-user Kanban board where several people work on the same board at once and every
card create / move / edit appears **instantly** for everyone else viewing that board,
powered by WebSockets (NestJS Gateways).

## 2. Why this is a valid capstone (keep the spine)

The capstone's real goal is **real-time, bidirectional communication over WebSockets via
NestJS Gateways**, plus a rigorous set of non-functional requirements. The domain is just
a vehicle. This project preserves all of that:

| Chat concept (default)           | Kanban equivalent (this project)             |
| -------------------------------- | -------------------------------------------- |
| Chat room                        | Board                                        |
| Join / leave room                | Join / leave board                           |
| Send message → broadcast to room | Move/create/update card → broadcast to board |
| JWT handshake on connect         | JWT handshake on connect (unchanged)         |

The WebSocket-vs-polling ADR is actually _stronger_ here, because live card movement and
presence make the case for push-based transport clearer than request/response polling.

## 3. Tech stack (mirrors the course monorepo, built from scratch in this repo)

> This repository starts empty. Nothing is copied from the course repo — the monorepo,
> auth, logging, health and metrics are all built here from scratch, following the same
> stack and conventions.

**Backend — `packages/api` (NestJS 12)**

- NestJS 12 (latest; the course repo used 10) (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`)
- **Real-time:** `@nestjs/websockets` + `@nestjs/platform-socket.io` with `socket.io`
- Auth: `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt`
- DB: PostgreSQL via `knex` + `pg` (migrations with `knex migrate:*`)
- Health: `@nestjs/terminus` (`/health` with DB ping)
- Metrics: `prom-client` (`/metrics` — request latency + error counts)
- Validation: `class-validator`, `class-transformer`
- Tests: Vitest (unit `*.spec.ts`, ships with Nest 12; replaces the course's Jest), `supertest` (e2e `*.e2e-spec.ts`)
- Lint: oxlint (ships with Nest 12 and Vite; replaces ESLint). TypeScript 6 across all packages

**Frontend — `packages/client` (React 19 + Vite)**

- React 19, Vite 8, TypeScript
- Data fetching/cache: `@tanstack/react-query`
- Routing: `react-router` v8
- **Real-time:** `socket.io-client`
- Tests: Vitest + `@testing-library/react`, Playwright (e2e), Storybook + a11y

**Infra**

- `docker-compose.yml` bringing up **frontend + backend + Postgres** with one command
- GitHub Actions CI/CD (test → build → push image to a registry)

## 4. Core functionality

1. **Auth** — users register and log in (JWT). The auth module is built from scratch.
2. **Boards** — a user sees a list of boards and opens one. A board has ordered
   **columns** (e.g. To Do / In Progress / Done) and **cards** within columns.
3. **Real-time collaboration** — when any member creates a card, moves a card between
   columns, reorders, or edits a card title/description, the change is broadcast to every
   other client currently viewing that board and their UI updates live.
4. **Per-board roles (RBAC)** — each board member has a role: `owner`, `editor` or
   `viewer`. Viewers can open the board and receive live updates but cannot change it;
   editors can create / move / edit / delete cards; owners can additionally manage members,
   change roles and delete the board. Enforced on **both** REST (guard + `@Roles()`
   decorator) and WebSocket events. Documented in `ADR/0006-board-role-based-access.md`.
5. **Presence (stretch)** — show who else is currently on the board.

## 5. WebSocket contract (NestJS Gateway)

Authenticate on connect by sending the JWT (query/auth payload); reject unauthenticated
sockets. The board id scopes the socket "room". Every event is also authorized against the
sender's board role: `joinBoard` requires membership (any role); card mutations require
`editor` or `owner`.

**Client → Server events**

- `joinBoard` `{ boardId }` — subscribe the socket to that board's room
- `leaveBoard` `{ boardId }`
- `createCard` `{ boardId, columnId, title }`
- `moveCard` `{ boardId, cardId, toColumnId, position }`
- `updateCard` `{ boardId, cardId, title?, description? }`
- `deleteCard` `{ boardId, cardId }`

**Server → Client events (broadcast to the board room, sender excluded where sensible)**

- `cardCreated` `{ card }`
- `cardMoved` `{ cardId, toColumnId, position }`
- `cardUpdated` `{ card }`
- `cardDeleted` `{ cardId }`
- `presence` `{ users: [...] }` (stretch)

**Concurrency rule:** server is authoritative. Card position is persisted on the server;
conflicting moves resolve **last-write-wins** by server receipt order. Document this in
the ADR.

## 6. Data model (Postgres / knex migrations)

- `users` — id, email (unique), password_hash, created_at
- `boards` — id, name, owner_id → users, created_at
- `board_members` — board_id, user_id, role (`owner` | `editor` | `viewer`) (many-to-many)
- `columns` — id, board_id → boards, name, position
- `cards` — id, column_id → columns, title, description, position, created_at, updated_at

## 7. The 8 Absolute Requirements (non-negotiable — failing any one fails the project)

1. **ADR** — `ADR/0005-real-time-communication-strategy.md`: justify **WebSockets** over
   long-polling / SSE for this collaborative use case.
2. **Clean git history** — feature branches, atomic commits, interactive rebase; PR to
   own fork (follow the repo's submission convention).
3. **Test coverage** — **≥ 90% backend** (enforced in CI), **≥ 80% frontend**.
4. **Structured logging** — all backend logs are structured JSON with a correlation id
   per request/socket event.
5. **Health checks** — `/health` endpoint verifying the Postgres connection (Terminus).
6. **Metrics** — `/metrics` endpoint exposing request latency and error counts
   (`prom-client`).
7. **Full Dockerization** — `docker-compose up` starts frontend + backend + Postgres.
8. **CI/CD pipeline** — GitHub Actions: lint + typecheck + tests + coverage gate, then
   build and push the Docker image(s) to a registry.

## 8. Suggested 4-day plan

- **Day 41 — Foundations & ADR.** Write ADR 0005. Add WS deps. DB migrations for
  boards/columns/cards/members. Board + card REST endpoints (CRUD) with validation and
  unit tests.
- **Day 42 — Real-time core.** NestJS Gateway with JWT auth on connect; implement
  join/leave/create/move/update/delete events and board-scoped broadcast. Backend unit +
  e2e tests toward the 90% gate.
- **Day 43 — Frontend.** React board UI (columns + draggable cards), `socket.io-client`
  connection management, React Query for initial load, live updates from socket events.
  Frontend tests toward 80%.
- **Day 44 — Operational readiness.** Structured JSON logging + correlation ids, `/health`,
  `/metrics`, `docker-compose` for the full stack, GitHub Actions CI/CD with coverage
  gates and image push. Final PR.

## 9. Scope guardrails

- Keep card drag-and-drop simple; do **not** attempt CRDT/operational-transform merging.
  Last-write-wins is the documented, intentional choice.
- Functionality is explicitly secondary. If time is tight, cut presence and extra board
  features before cutting any of the 8 requirements.
- Auth, logging, health and metrics are built from scratch in this repo (it starts
  empty), following the course's stack and conventions. Build the structured logger
  early so every later module uses it from day one.
- RBAC is cut after presence but before any of the 8 requirements if time runs short.
