# 0001. Monorepo with npm workspaces and a shared contract package

- **Status:** Accepted
- **Date:** 2026-11-06
- **Phase:** 0

## Context

The project has a NestJS backend and a React frontend that talk over two channels: REST
and WebSockets. The capstone requires a single `docker-compose up` for the whole stack
and one CI pipeline with coverage gates for both sides. The WebSocket channel has no
schema enforced at runtime: if the server emits `cardMoved` and the client listens for
`cardMove`, nothing errors. The message just never arrives.

## Decision

- One git repository with **npm workspaces**: `packages/api`, `packages/client` and
  `packages/shared`, all scoped as `@kanban/*`.
- One root `package.json` with workspace-wide scripts (`build`, `test`, `lint`,
  `typecheck`, `format`, `db:*`), one `package-lock.json`, one hoisted `node_modules`.
- **`@kanban/shared`** holds the WebSocket event names and payload types. It is compiled
  with `tsc` to `dist/` (JS + `.d.ts`) and consumed through its `exports` map, exactly
  like a published npm package.
- Build order: shared first, then api and client. The root `postinstall` builds shared
  so a fresh clone works after `npm install`. During development `npm run dev:shared`
  rebuilds it on save.

![Monorepo packages](../docs/diagrams/monorepo-packages.drawio.svg)

## Alternatives considered

| Option                                        | Pros                                         | Cons                                                                                                |
| --------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Two separate repositories                     | Fully independent deploys                    | Duplicate CI, no shared types, two PRs per feature, harder for one person to review                 |
| pnpm workspaces / Turborepo                   | Stricter dependency isolation, build caching | Extra tools to learn; npm ships with Node and is enough at this size                                |
| Shared package consumed from `.ts` source     | No build step                                | Nest compiles with `tsc` and runs plain Node; importing raw `.ts` across packages needs workarounds |
| Shared package via TS project references      | TypeScript works out build order             | More `tsconfig` concepts; Vite still needs compiled output                                          |
| No shared package (duplicate the event names) | Simplest wiring                              | Server and client can drift silently, the exact bug class we want to rule out                       |

## Consequences

- A typo in an event name or payload field fails **at compile time** on both sides.
- `shared` must be rebuilt after edits. A stale `dist/` is the main gotcha, solved by
  `dev:shared` (watch mode) and by root `build` / `postinstall` ordering.
- The Docker images (Phase 5) must copy and build `packages/shared` before the app that
  uses it.
- Every package uses one TypeScript version (see [ADR-0002](0002-toolchain.md)), so the
  shared types are checked identically everywhere.
