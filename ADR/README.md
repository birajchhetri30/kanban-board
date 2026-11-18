# Architecture Decision Records

An ADR is a short document that records **one** significant decision: the context, what
we chose, what we rejected, and what it costs us. ADRs are never edited to change a
decision. A new ADR supersedes the old one, so the history of _why_ stays readable.

Copy [`template.md`](template.md) to start a new one. Number them sequentially.

| #    | Title                                                                                                                 | Status   | Phase |
| ---- | --------------------------------------------------------------------------------------------------------------------- | -------- | ----- |
| 0001 | [Monorepo with npm workspaces and a shared contract package](0001-monorepo-npm-workspaces.md)                         | Accepted | 0     |
| 0002 | [Toolchain: NestJS 12, Node 26, TypeScript 6, Vitest, oxlint, ESM](0002-toolchain.md)                                 | Accepted | 0     |
| 0003 | [Local Postgres via docker-compose with a separate test database](0003-local-postgres-docker-compose.md)              | Accepted | 0     |
| 0004 | [Data access with knex, and integer card positions under a board lock](0004-data-access-and-card-ordering.md)         | Accepted | M1    |
| 0005 | [Real-time communication: WebSockets (Socket.IO) over long-polling and SSE](0005-real-time-communication-strategy.md) | Accepted | M1    |
| 0006 | [Per-board roles (owner, editor, viewer), checked on every request and event](0006-board-role-based-access.md)        | Accepted | M4    |
| 0007 | [Concurrency: the server decides, last write wins, users are told](0007-concurrency-last-write-wins.md)               | Accepted | M2    |

The design docs in [`docs/`](../docs) describe how the system behaves. The ADRs record why
it was built that way.
