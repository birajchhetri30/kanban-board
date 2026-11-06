# 0003. Local Postgres via docker-compose with a separate test database

- **Status:** Accepted
- **Date:** 2026-11-06
- **Phase:** 0

## Context

The API needs PostgreSQL from Phase 1 onwards. Development happens on two laptops, so
setup must be repeatable with one command. The e2e tests (needed for the 90% backend
coverage gate) will create and delete rows, and must never touch development data.
Requirement 7 says `docker-compose up` must eventually start frontend + backend +
Postgres.

## Decision

- `docker-compose.yml` at the repo root runs **`postgres:18-alpine`** as the only
  service for now. The api and client services are added in Phase 5.
- Credentials and the host port come from `.env` (template: `.env.example`), with safe
  local defaults (`kanban` / `kanban`, port 5432). `.env` is git-ignored.
- Data lives in a **named volume** (`postgres-data`), so it survives `docker compose down`.
- An init script (`docker/postgres/init/01-create-test-db.sql`) creates a second database,
  **`kanban_test`**, on first start. Tests use `DATABASE_URL_TEST`.
- A `pg_isready` **healthcheck** lets `docker compose up --wait` (and, later, the api
  service) block until the database actually accepts connections.
- Root scripts: `npm run db:up`, `db:down`, `db:reset` (wipes the volume).

## Alternatives considered

| Option                                 | Pros                   | Cons                                                                |
| -------------------------------------- | ---------------------- | ------------------------------------------------------------------- |
| Postgres installed natively            | No Docker needed       | Different versions on each laptop; manual setup; not reusable in CI |
| Hosted database (Neon, Supabase…)      | Nothing to run locally | Needs internet and an account; tests hit a shared remote DB         |
| Testcontainers (fresh DB per test run) | Perfect isolation      | Slower test runs, more moving parts; can be adopted later if needed |
| Same database for dev and tests        | Simplest               | Tests wipe your dev data, or dev data breaks test assumptions       |

## Consequences

- `npm run db:up` gives an identical database on any machine with Docker.
- Init scripts run **only when the volume is empty**. Changing them requires
  `npm run db:reset`, which deletes all local data.
- If port 5432 is already in use (e.g. a native Postgres), set `POSTGRES_PORT` in `.env`
  and update the URLs to match.
- CI (Phase 5) can use the same image as a service container, so tests run against the
  same Postgres major everywhere.
