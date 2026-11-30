# Requirements, business rules and targets

This document turns the [brief](../capstone-kanban-brief.md) into rules that can be built
and tested. Where it and the brief disagree, this document wins. Each rule names how it
is verified (see [testing-strategy.md](testing-strategy.md)).

## 1. Outcomes this project demonstrates

1. **Live collaboration that stays consistent.** Several users edit one board at once,
   every client ends up showing the same state as the database, and conflicts are
   resolved by a documented rule that users can see when it affects them.
2. **Access control on every path.** The same permission rules apply to REST requests
   and WebSocket events. A user who loses access stops receiving updates immediately.
3. **Operational readiness.** The system can be observed (structured logs, health,
   metrics), started with one command, and is checked by CI on every change.
4. **A visible engineering process.** Requirements → risks → decisions (ADRs) →
   incremental milestones → tests and measurements that check the assumptions. See
   [development-plan.md](development-plan.md).

## 2. "Production-ready", in measurable terms

These are the targets for a **single API instance** running in the local Docker setup on
a developer laptop. They are checked in milestone M6 with a small load script (see
[testing-strategy.md §6](testing-strategy.md#6-performance-check)). If a target is missed,
the measured number and the reason are recorded instead of being hidden.

**Measured in M6: all targets met** (broadcast p95 14 ms, board load p95 9 ms, every
client received every event). Details are in [testing-strategy.md §6](testing-strategy.md#results-2026-11-18-one-api-container-docker-desktop-on-a-windows-laptop).

| Area            | Target                                                                                                                                          | How it is checked                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Concurrency     | **50** clients connected to one board, **200** sockets in total across boards                                                                   | Load script                             |
| Update latency  | **p95 < 250 ms** from the server receiving an event to the other clients receiving the broadcast                                                | Load script timestamps                  |
| Board load      | **p95 < 300 ms** for `GET /boards/:id` with 200 cards                                                                                           | `/metrics` latency histogram            |
| Consistency     | After any sequence of concurrent moves, positions in each column are `0..n-1` with no gaps or duplicates, and every client matches the database | e2e concurrency test + DB constraint    |
| Recovery        | After a dropped connection or an API restart, the client reconnects and shows the correct board within **5 s**, with no manual refresh          | Playwright test + manual check          |
| Observability   | Every log line is JSON. Every request or socket event log carries a `correlationId`                                                             | Logger unit test, log inspection        |
| Health          | `/health` returns `200` when Postgres is reachable and `503` when it is not                                                                     | e2e test                                |
| Quality gates   | Backend coverage **≥ 90%**, frontend **≥ 80%**. Lint and typecheck clean. All enforced in CI                                                    | CI pipeline                             |
| One-command run | `docker compose up` starts the client, API and Postgres from a clean clone                                                                      | Manual check on a clean clone, CI build |

**Out of scope (and why):** running several API instances (would need the Socket.IO Redis
adapter and sticky sessions), high availability, rate limiting, email delivery, and
refresh tokens. Each is noted as a future step in the relevant ADR.

## 3. Roles and permissions

Every board member has exactly one role: `owner`, `editor` or `viewer`. A board has
**exactly one owner**: the user who created it (enforced by a database constraint, see
[data-model.md](data-model.md)).

| Action                                                  | Owner | Editor | Viewer |      Not a member      |
| ------------------------------------------------------- | :---: | :----: | :----: | :--------------------: |
| Create a board (becomes its owner)                      |   —   |   —    |   —    | ✓ (any logged-in user) |
| See the board in "my boards", open it, get live updates |   ✓   |   ✓    |   ✓    |       ✗ (`404`)        |
| See the member list and presence                        |   ✓   |   ✓    |   ✓    |           ✗            |
| Create, edit, move, reorder, delete cards               |   ✓   |   ✓    |   ✗    |           ✗            |
| Rename the board                                        |   ✓   |   ✗    |   ✗    |           ✗            |
| Delete the board                                        |   ✓   |   ✗    |   ✗    |           ✗            |
| Add a member, change a role, remove a member            |   ✓   |   ✗    |   ✗    |           ✗            |

- A non-member gets **`404 Not Found`**, not `403`, so the API never confirms that a board
  exists to someone outside it. A member without the needed role gets `403 Forbidden`.
- Roles are read from the database **on every request and every socket event**, so a role
  change or removal takes effect on the user's very next action.

## 4. Business rules per operation

### Accounts

| Operation | Rules                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Register  | Email (valid, unique, stored lower-case), name (1–50 chars), password (8–72 chars, bcrypt's limit). Duplicate email → `409`     |
| Log in    | Wrong email or password → `401` with the same message for both, so emails can't be discovered. Returns a JWT valid for 12 hours |

### Boards

| Operation | Rules                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create    | Name 1–100 chars. Creates the board, the owner membership and three columns (To Do, In Progress, Done) **in one transaction**                                         |
| List      | Only boards the user is a member of, with the user's role on each                                                                                                     |
| Get       | Board, columns and cards in order, and the caller's role                                                                                                              |
| Rename    | Owner only. Same validation as create. Every member sees the new name straight away                                                                                   |
| Delete    | Owner only. Deletes columns, cards and memberships (database cascade). Every member is told: viewers are sent back to their board list, and open lists drop the board |

### Columns

Columns are **fixed** in this version: every board has the same three, created with the
board. Adding, renaming, reordering and deleting columns are out of scope, because the
brief's real-time contract only covers cards. If columns become editable later, deleting
a column that still has cards will be rejected with `409`.

### Cards

| Operation | Rules                                                                                                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create    | Editor or owner. Title 1–200 chars, description 0–2000 chars. Added at the **end** of the target column                                                                                 |
| Update    | Editor or owner. Title and/or description, same limits. Last write wins (see [realtime-protocol.md §5](realtime-protocol.md#5-concurrency-and-conflict-feedback))                       |
| Move      | Editor or owner. Target column must belong to **the same board**. Position is clamped to `0..n`. Other cards in the source and target columns are renumbered so positions stay `0..n-1` |
| Delete    | Editor or owner. Remaining cards in the column are renumbered                                                                                                                           |

### Members

| Operation   | Rules                                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Add         | Owner only. By the email of an **existing** account, as `editor` or `viewer`. Unknown email → `404`. Already a member → `409` |
| Change role | Owner only. Between `editor` and `viewer`. The owner's own role can't be changed (one owner per board)                        |
| Remove      | Owner only. The owner can't remove themself. A removed member who is viewing the board is disconnected from it right away     |

## 5. Edge cases

| Situation                                                              | Expected behaviour                                                                                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Empty board (no cards)                                                 | Shows three empty columns. Any empty column accepts a dropped card                                                                                                                   |
| Moving a card to a column of another board                             | Rejected (`VALIDATION_FAILED`). Cards never leave their board                                                                                                                        |
| Position larger than the column length, or negative                    | Clamped to the end or the start                                                                                                                                                      |
| Two users move the **same** card at the same moment                    | The move the server receives last wins. Both clients end up showing the final position, and the user whose move was overridden sees a notice                                         |
| Two users move **different** cards in the same column at once          | Both moves apply. The column is locked during each move, so positions never collide                                                                                                  |
| A card is deleted while someone else is editing or moving it           | Their action gets a `NOT_FOUND` error. Their client removes the card and shows "deleted by &lt;name&gt;"                                                                             |
| A member's role is lowered to viewer while they're on the board        | Their next change is rejected (`FORBIDDEN`). Their UI switches to read-only straight away                                                                                            |
| A member is removed, or the board is deleted, while they're viewing it | They're taken out of the board's room, stop getting updates, and are sent to their board list with a message. If they have the board list open instead, the board disappears from it |
| The connection drops or the API restarts                               | The client reconnects automatically, joins the board again, and reloads the board state over REST, so missed events don't matter                                                     |
| The JWT expires while a socket is connected                            | The open connection keeps working (access is still checked against the database on every event). The next reconnect fails, and the user is sent to log in                            |
| Malformed socket payload (missing field, wrong type)                   | Rejected with a `VALIDATION_FAILED` error. The connection stays open and nothing is saved                                                                                            |
