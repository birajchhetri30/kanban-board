# 0004. Data access with knex, and integer card positions renumbered under a board lock

- **Status:** Accepted
- **Date:** 2026-11-19
- **Phase:** M1

## Context

The API needs to read and write five related tables (see
[docs/data-model.md](../docs/data-model.md)). Two things make data access more than
plain CRUD:

1. **Card order.** Cards are ordered inside a column, and users reorder them all the
   time. Several users can move cards on the same board at the same moment, and the
   order must never end up with gaps, duplicates or lost cards.
2. **Rules the database should enforce.** One owner per board, valid roles, unique
   positions. If application code has a bug, the database should still refuse bad data.

The team is learning backend development, so the SQL that runs should be easy to see and
explain.

## Decision

**Data access: knex (query builder + migrations), no ORM.**

- One shared knex instance (connection pool) injected with `@Inject(KNEX)`.
- Migrations are TypeScript files in `src/database/migrations`, run by
  `src/database/migrate.ts` (`npm run db:migrate`, and before the e2e suite).
- Rows are mapped to API objects by small explicit functions (`toCard`, `toSummary`).

**Card order: integer positions `0..n-1`, renumbered inside a transaction.**

- A move, create or delete runs in one transaction that first **locks the board's
  column rows** (`SELECT … FOR UPDATE`, always in position order). Changes to the same
  board therefore run one after another, which also defines "last write wins" (ADR 0007).
- A move shifts the cards between the old and new place by one, then writes the card's
  new column and position. Requested positions are clamped to the valid range.
- `UNIQUE (column_id, position) DEFERRABLE INITIALLY DEFERRED` makes duplicate positions
  impossible. It is checked at commit, so the renumbering can pass through temporary
  duplicates inside the transaction.

## Alternatives considered

| Option                                          | Pros                                                                    | Cons                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **knex** (chosen)                               | SQL stays visible; easy row locks, raw constraints; built-in migrations | Row ↔ object mapping and result types written by hand                                        |
| Prisma / TypeORM                                | Less code for CRUD, generated types                                     | Locking and deferred constraints are less direct; more framework to learn                    |
| **Integer positions + renumbering** (chosen)    | Simple to reason about and test; positions are always `0..n-1`          | A move updates up to all cards in two columns (fine for tens to hundreds of cards)           |
| Fractional positions (e.g. 1.5 between 1 and 2) | A move updates only one row                                             | Precision runs out after many moves → needs rebalancing; harder to test and explain          |
| Linked list (each card points to the next)      | One or two rows per move                                                | Reading in order needs a recursive query; broken links are hard to repair                    |
| Lock only the source and target columns         | Moves on different columns of a board run in parallel                   | More code (lock order, re-checking the card's column after locking) for no visible gain here |

## Consequences

- Concurrent moves are safe, and an e2e test fires 30 moves at once and checks that
  positions stay `0..n-1`.
- All writes to one board are serialized. At the target scale (50 users on a board) each
  transaction takes a few milliseconds, so that's fine. It is checked by the load test in
  M6. Fractional positions are the fallback if it ever isn't.
- Mapping code has to be kept in step with the schema. The shared types in
  `@kanban/shared` and `tsc` catch most mismatches.
