# Collaborative Real-Time Kanban Board

A multi-user Kanban board where several people work on the same board at once. Every card
create / move / edit / delete shows up **instantly** for everyone else viewing that board,
pushed over WebSockets (NestJS Gateway + Socket.IO).

This is the capstone project for a fullstack course. Features matter less than
**quality, architecture and operational readiness**. The full spec is in
[`capstone-kanban-brief.md`](capstone-kanban-brief.md).

> **Status:** 🚧 Phase 0 (foundations) has not started yet. This README will be updated as
> each phase lands.

---

## Features

- **Auth**: register / log in with email + password, stateless JWT.
- **Boards**: ordered columns (To Do / In Progress / Done …) holding ordered cards.
- **Real-time collaboration**: card changes are broadcast to everyone in the board's
  socket room. The server is authoritative, and conflicting moves resolve
  **last-write-wins** in the order the server receives them.
- **Per-board roles (RBAC)**: `owner` / `editor` / `viewer`, enforced on both REST
  endpoints and WebSocket events.
- **Presence** *(stretch)*: see who else is currently on the board.

## Tech stack

| Layer     | Tech |
| --------- | ---- |
| Backend   | NestJS 12, `@nestjs/websockets` + Socket.IO, Passport JWT, bcrypt, class-validator |
| Database  | PostgreSQL, `knex` (query builder + migrations) |
| Frontend  | React 19, Vite, TypeScript, TanStack React Query, React Router, `socket.io-client`, `@dnd-kit` |
| Testing   | Vitest, Supertest (API e2e), React Testing Library, Playwright, Storybook (a11y) |
| Tooling   | TypeScript 6, oxlint, Prettier |
| Ops       | Structured JSON logs with correlation ids, `/health` (Terminus), `/metrics` (prom-client) |
| Infra     | Node 26 LTS, npm workspaces, Docker + docker-compose, GitHub Actions CI/CD, images on GitHub Container Registry |

## Repository layout (planned)

```
.
├── packages/
│   ├── api/        # NestJS backend (REST + WebSocket gateway)
│   ├── client/     # React + Vite frontend
│   └── shared/     # WebSocket event names + payload types used by api and client
├── ADR/            # Architecture Decision Records
├── docs/
│   └── diagrams/   # draw.io diagrams (.drawio.svg, editable and render on GitHub)
├── docker-compose.yml
└── .github/workflows/
```

## Non-negotiable requirements

| # | Requirement | Where it lives |
| - | ----------- | -------------- |
| 1 | ADR justifying WebSockets over long-polling / SSE | `ADR/0005-real-time-communication-strategy.md` |
| 2 | Clean git history (feature branches, atomic commits, rebase) | git log |
| 3 | Test coverage ≥ 90% backend (CI-enforced), ≥ 80% frontend | CI coverage gate |
| 4 | Structured JSON logging with a correlation id per request / socket event | `packages/api` logger |
| 5 | `/health` checks the Postgres connection | `packages/api` health module |
| 6 | `/metrics` exposes request latency + error counts | `packages/api` metrics module |
| 7 | `docker-compose up` starts frontend + backend + Postgres | `docker-compose.yml` |
| 8 | CI/CD: lint, typecheck, tests, coverage gate, then build and push images | `.github/workflows/` |

## Roadmap

The work is split into phases. Each phase is one feature branch with atomic commits.

| Phase | Course day | Scope |
| ----- | ---------- | ----- |
| **0: Foundations** | (pre-41) | Monorepo scaffold, TS / ESLint / Prettier, Postgres in docker-compose, architecture diagram, first ADRs |
| **1: Auth & data** | 41 | Structured logger + correlation ids, knex migrations, register/login (JWT), boards / columns / cards REST + validation + unit tests, ADR-0005 |
| **2: RBAC** | 41–42 | `board_members.role`, `@Roles()` decorator + board role guard, member management, ADR-0006 |
| **3: Real-time core** | 42 | Socket.IO gateway, JWT handshake, join/leave + card events, role checks on events, unit + e2e tests toward 90% |
| **4: Frontend** | 43 | Board UI with drag-and-drop, React Query initial load, live socket updates, tests toward 80% |
| **5: Operational readiness** | 44 | `/health`, `/metrics`, full-stack docker-compose, GitHub Actions CI/CD with coverage gates + image push, final PR |

## Getting started

> Setup instructions will be added when Phase 0 lands.

## Documentation

- [Project brief](capstone-kanban-brief.md)
- Architecture Decision Records: `ADR/` *(coming in Phase 0)*
- Diagrams: `docs/diagrams/` *(coming in Phase 0)*
