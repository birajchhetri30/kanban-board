# Collaborative Real-Time Kanban Board

A multi-user Kanban board where several people work on the same board at once. Every card
create / move / edit / delete shows up **instantly** for everyone else viewing that board,
pushed over WebSockets (NestJS Gateway + Socket.IO).

This is the capstone project for a fullstack course. Features matter less than
**quality, architecture and operational readiness**. The full spec is in
[`capstone-kanban-brief.md`](capstone-kanban-brief.md).

> **Status:** ✅ M0 foundations (monorepo, tooling, local Postgres, ADRs, diagrams) and
> ✅ M0.5 design (requirements, data model, real-time protocol, testing strategy, plan).
> ✅ All milestones done (M0–M6). 176 API tests (99.8% lines), 65 client tests (97.8%),
> 2 browser tests on the Docker stack, and a load test: broadcast p95 **14 ms** with 50
> clients on a board (target 250 ms). See [measured results](docs/testing-strategy.md#results-2026-11-18-one-api-container-docker-desktop-on-a-windows-laptop).

## What this project demonstrates

1. **Live collaboration that stays consistent:** every client converges on the database
   state, and conflicts follow a documented rule that users can see.
2. **Access control on every path:** the same role rules on REST and WebSocket events.
3. **Operational readiness:** structured logs, health, metrics, one-command startup, CI/CD.
4. **Engineering process:** requirements → risks → decisions (ADRs) → MVP and milestones →
   tests and measurements that check the assumptions.

Measurable targets (concurrency, latency, recovery, coverage) are listed in
[docs/requirements.md](docs/requirements.md#2-production-ready-in-measurable-terms).

---

## Features

- **Auth**: register / log in with email + password, stateless JWT.
- **Boards**: ordered columns (To Do / In Progress / Done …) holding ordered cards. The
  owner can rename or delete a board, and every member sees it straight away.
- **Real-time collaboration**: card changes are broadcast to everyone in the board's
  socket room. The server is authoritative, and conflicting moves resolve
  **last-write-wins** in the order the server receives them.
- **Per-board roles (RBAC)**: `owner` / `editor` / `viewer`, enforced on both REST
  endpoints and WebSocket events.
- **Presence** _(stretch)_: see who else is currently on the board.
- **Conflict notices** _(stretch)_: a user is told when someone else's later change
  overrides theirs.
- **Board details**: each card shows who added it, a description preview and when it
  last changed; cards someone else just changed glow briefly with that person's
  initials; a filter box, a progress bar and a Live / Offline indicator.

## Architecture

![System architecture](docs/diagrams/architecture.drawio.svg)

The diagrams are `.drawio.svg` files: GitHub renders them like images, and they open fully
editable in [draw.io](https://app.diagrams.net) or the VS Code _Draw.io Integration_
extension.

| One card move, end to end                                 | Data model                                         |
| --------------------------------------------------------- | -------------------------------------------------- |
| ![Move flow](docs/diagrams/realtime-move-flow.drawio.svg) | ![Data model](docs/diagrams/data-model.drawio.svg) |

More: [CI/CD pipeline](docs/diagrams/ci-cd.drawio.svg) · [monorepo packages](docs/diagrams/monorepo-packages.drawio.svg).

## Tech stack

| Layer    | Tech                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------- |
| Backend  | NestJS 12, `@nestjs/websockets` + Socket.IO, JWT (`@nestjs/jwt`), bcrypt, class-validator                       |
| Database | PostgreSQL 18, `knex` (query builder + migrations)                                                              |
| Frontend | React 19, Vite, TypeScript, TanStack React Query, React Router, `socket.io-client`, `@dnd-kit`                  |
| Testing  | Vitest, Supertest (API e2e), `socket.io-client` (gateway e2e), React Testing Library, Playwright                |
| Tooling  | TypeScript 6, oxlint, Prettier                                                                                  |
| Ops      | Structured JSON logs with correlation ids, `/health` (Terminus), `/metrics` (prom-client)                       |
| Infra    | Node 26 LTS, npm workspaces, Docker + docker-compose, GitHub Actions CI/CD, images on GitHub Container Registry |

## Repository layout

```
.
├── packages/
│   ├── api/           # @kanban/api: NestJS backend (REST + WebSocket gateway)
│   ├── client/        # @kanban/client: React + Vite frontend
│   └── shared/        # @kanban/shared: WebSocket event names + payload types
├── ADR/               # Architecture Decision Records
├── docs/              # design docs (requirements, data model, protocol, testing, plan)
│   └── diagrams/      # draw.io diagrams (.drawio.svg: render on GitHub, editable in draw.io)
├── docker/postgres/   # Postgres init scripts (creates the kanban_test database)
├── docker-compose.yml # full stack: postgres + api + client (nginx)
├── .env.example       # copy to .env
└── .github/workflows/ # CI/CD: checks, coverage gates, images to GHCR
```

## Non-negotiable requirements

| #   | Requirement                                                              | Where it lives                                 |
| --- | ------------------------------------------------------------------------ | ---------------------------------------------- |
| 1   | ADR justifying WebSockets over long-polling / SSE                        | `ADR/0005-real-time-communication-strategy.md` |
| 2   | Clean git history (feature branches, atomic commits, rebase)             | git log                                        |
| 3   | Test coverage ≥ 90% backend (CI-enforced), ≥ 80% frontend                | CI coverage gate                               |
| 4   | Structured JSON logging with a correlation id per request / socket event | `packages/api` logger                          |
| 5   | `/health` checks the Postgres connection                                 | `packages/api` health module                   |
| 6   | `/metrics` exposes request latency + error counts                        | `packages/api` metrics module                  |
| 7   | `docker-compose up` starts frontend + backend + Postgres                 | `docker-compose.yml`                           |
| 8   | CI/CD: lint, typecheck, tests, coverage gate, then build and push images | `.github/workflows/`                           |

## Roadmap

An MVP first, then small milestones. Each milestone is one feature branch and one PR.
Dates, "done when" criteria, the cut list and the risk register are in
[docs/development-plan.md](docs/development-plan.md).

| Milestone                        | Scope                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **M0: Foundations** ✅           | Monorepo scaffold, TS / oxlint / Prettier, Postgres in docker-compose, architecture diagram, ADRs 0001–0003                                |
| **M0.5: Design** ✅              | Requirements and business rules, data model, real-time protocol, testing strategy, plan                                                    |
| **M1: Backend foundation** ✅    | Config check, structured logger + correlation ids, migrations, register / log in (JWT), boards and cards REST, add member. ADRs 0004, 0005 |
| **M2: Real-time core** ✅        | Socket.IO gateway, JWT handshake, join / leave + card events with acks, broadcasts, safe concurrent moves. ADR 0007                        |
| **M3: Frontend → MVP** ✅        | Board UI with drag-and-drop, React Query initial load, live socket updates, optimistic moves, reconnect. **Two users collaborate live**    |
| **M4: Roles & membership** ✅    | Full owner / editor / viewer rules, member management, `accessChanged`, read-only UI. ADR 0006                                             |
| **M5: Operational readiness** ✅ | `/health`, `/metrics`, full-stack docker-compose, GitHub Actions CI/CD with coverage gates + image push                                    |
| **M6: Hardening & docs**         | Presence, conflict notices, Playwright tests, load test with measured numbers, final diagrams                                              |

## Getting started

### Run everything with Docker

**Prerequisite:** Docker Desktop.

```bash
docker compose up --build
```

Open http://localhost:8080. The API's health and metrics are at
http://localhost:3000/health and http://localhost:3000/metrics. No `.env` is needed (local
defaults are used). See [docs/operations.md](docs/operations.md) for configuration, logs
and the CI/CD pipeline.

**Demo data:** `docker compose exec api node dist/database/seed.js` (or `npm run db:seed`
when developing) creates a board shared by three accounts: `alice@demo.test` (owner),
`bob@demo.test` (editor) and `carol@demo.test` (viewer), all with the password
`demo-password`. They are for local demos only.

### Develop locally

**Prerequisites:** Node 26 (see `.nvmrc`), npm 11+, Docker Desktop.

```bash
cp .env.example .env     # local settings (git-ignored)
npm install              # installs everything and builds @kanban/shared
npm run db:up            # starts Postgres 18 and waits until it is healthy
npm run db:migrate       # creates the tables
```

Set `JWT_SECRET` in `.env` to a long random string (the API refuses to start with a
missing or short one).

Then, in separate terminals:

```bash
npm run dev:shared       # rebuild shared types on save
npm run dev:api          # http://localhost:3000
npm run dev:client       # http://localhost:5173
```

### Scripts (run from the repo root)

| Script                            | What it does                                                  |
| --------------------------------- | ------------------------------------------------------------- |
| `npm run build`                   | Builds shared, then api and client                            |
| `npm test`                        | Runs Vitest in every package (API e2e tests need Postgres up) |
| `npm run db:migrate`              | Applies database migrations to `DATABASE_URL`                 |
| `npm run db:seed`                 | Adds the demo board and accounts (does nothing if present)    |
| `npm run test:e2e:browser`        | Playwright tests against a running stack (`E2E_BASE_URL`)     |
| `node scripts/load-test.mjs`      | Load test against a running API (`API_URL`)                   |
| `npm run typecheck`               | Runs `tsc` in every package (Vitest does not type-check)      |
| `npm run lint`                    | Runs oxlint in every package                                  |
| `npm run format` / `format:check` | Formats / checks formatting with Prettier                     |
| `npm run db:up` / `db:down`       | Starts / stops Postgres (data is kept in a Docker volume)     |
| `npm run db:reset`                | **Deletes** local DB data and recreates it (re-runs init SQL) |

Run one package script with `-w`, e.g. `npm run test:e2e -w @kanban/api`.

## Documentation

- [Project brief](capstone-kanban-brief.md)
- [Requirements, business rules and targets](docs/requirements.md): permission matrix,
  rules per operation, edge cases, measurable targets
- [Data model](docs/data-model.md): ER diagram, constraints, how card ordering works
- [Real-time protocol](docs/realtime-protocol.md): events, payloads, acks and errors,
  conflict handling, sequence diagrams
- [Testing strategy](docs/testing-strategy.md): test levels, real-time risks and their
  tests, coverage gates
- [Development plan](docs/development-plan.md): MVP, timeboxed milestones, risks,
  engineering log
- [Technology choices](docs/tech-choices.md): why each piece of the stack, and the trade-offs
- [Operations](docs/operations.md): running, configuration, health, metrics, logs, CI/CD
- [Architecture Decision Records](ADR/README.md)
- Diagrams: [system architecture](docs/diagrams/architecture.drawio.svg) ·
  [card move flow](docs/diagrams/realtime-move-flow.drawio.svg) ·
  [data model](docs/diagrams/data-model.drawio.svg) · [CI/CD](docs/diagrams/ci-cd.drawio.svg) ·
  [monorepo packages](docs/diagrams/monorepo-packages.drawio.svg)
