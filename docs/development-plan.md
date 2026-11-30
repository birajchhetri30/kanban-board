# Development plan

A timeboxed plan with an MVP first, then small milestones that each add something that
can be shown working. Each milestone is one feature branch and one pull request, and CI
must pass before it's merged.

## 1. How the work is approached

1. **Understand the requirements:** turn the brief into business rules, a permission
   matrix, edge cases and measurable targets ([requirements.md](requirements.md)).
2. **Find the hard parts early:** list the risks (below), especially the consistency
   ones that come with real-time editing.
3. **Decide and record:** every significant choice gets an ADR with the alternatives
   and trade-offs ([ADR/](../ADR/README.md)).
4. **Deliver in slices:** an MVP that works end to end first, then add features in order
   of value.
5. **Check the assumptions:** each risk has a test or a measurement
   ([testing-strategy.md](testing-strategy.md)).
6. **Learn and adjust:** at the end of each milestone, write a short entry in the
   engineering log (§5): what worked, what changed, what was learned.

## 2. MVP

> **Two people, logged in on two browsers, share a board and see each other's card
> changes live.**

In the MVP: register and log in, create a board (with its three columns), add a member by
email (as an editor), create / edit / move / delete cards over WebSockets, live updates
for everyone on the board, and reconnecting.

Not in the MVP (added in later milestones): viewer role and member management screens,
health and metrics, Docker for the whole stack, CI/CD, presence, conflict notices.

## 3. Milestones

Planned dates assume a final review in early December 2026.

| Milestone                     | Timebox   | Delivers                                                                                                                                                             | Done when                                                     |
| ----------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **M0: Foundations** ✅        | done      | Monorepo, tooling, local Postgres, ADRs 0001–0003, architecture diagram                                                                                              | Merged                                                        |
| **M0.5: Design** ✅           | Nov 18    | Requirements and rules, data model, real-time protocol, testing strategy, this plan                                                                                  | Reviewed and merged                                           |
| **M1: Backend foundation**    | Nov 19–20 | Config check, structured logger with correlation ids, migrations, register / log in, boards and cards REST with role checks, add member by email. ADR 0004, ADR 0005 | API e2e tests pass against Postgres, coverage ≥ 90%           |
| **M2: Real-time core**        | Nov 21–22 | Socket.IO gateway: JWT handshake, join / leave, card events with acks, broadcasts, locked moves. ADR 0007 (concurrency)                                              | Real-time e2e risks 1–8 and 11 pass                           |
| **M3: Frontend → MVP**        | Nov 23–25 | Login / register, board list, board page with drag-and-drop, live updates, optimistic moves, reconnect                                                               | **MVP demo works with two browsers.** Frontend coverage ≥ 80% |
| **M4: Roles and membership**  | Nov 26    | Full owner / editor / viewer matrix, change role, remove member, `accessChanged`, members panel, read-only mode. ADR 0006                                            | Permission-matrix tests and risks 9–10 pass                   |
| **M5: Operational readiness** | Nov 27–28 | `/health`, `/metrics`, Dockerfiles, full `docker compose up`, GitHub Actions CI/CD with coverage gates and image push to GHCR                                        | CI green on `main`, images in GHCR, clean-clone check passes  |
| **M6: Hardening and docs**    | Nov 29–30 | Presence, conflict notices, Playwright tests, load-test script and measured numbers, final draw.io diagrams, final README                                            | All targets measured and written down                         |
| **Presentation**              | Dec 1–2   | Slide deck, demo script, rehearsal                                                                                                                                   | Rehearsed once end to end                                     |

**If time runs short, cut in this order:** presence → conflict notices → load-test script
→ Playwright tests (keep test 1) → the viewer role. **Never** any of the eight required
items in the brief.

## 4. Risks and assumptions

| Risk or assumption                                                                     | Impact | How it's handled or checked                                                                        |
| -------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------- |
| Concurrent moves corrupt card order                                                    | High   | Row locks + deferred unique constraint + concurrency e2e test (risk 6)                             |
| Sockets bypass the permission checks that REST has                                     | High   | One access service used by both REST guards and the gateway. Permission-matrix tests on both paths |
| Clients drift out of date after a disconnect                                           | Medium | Rejoin + refetch on reconnect. Tested with a fake socket and in Playwright                         |
| Overwritten edits confuse users (last write wins)                                      | Medium | `by` on every broadcast, conflict notices. Version check on edits noted as the next step           |
| Reaching 90% backend coverage costs too much time                                      | Medium | Write tests alongside each feature, not at the end. CI gate from M5                                |
| **Assumption:** renumbering integers is fast enough (≤ a few hundred cards per column) | Low    | Measured in the load test. Fractional positions are the fallback (ADR 0004)                        |
| **Assumption:** one API instance is enough for the targets                             | Low    | Measured in the load test. Redis adapter documented as the scaling path                            |
| New toolchain versions (NestJS 12, Node 26, Vitest) behave differently from tutorials  | Low    | Already hit once in Phase 0 (typecheck catches what Vitest doesn't). ADR 0002                      |

## 5. Engineering log

A short entry per milestone: what was delivered, what changed from the plan, what was
learned.

- **M0 (foundations).** Generated e2e test passed with a broken type import, because
  Vitest strips types without checking them. Added a separate `typecheck` step that CI
  will run.
- **M0.5 (design review).** Review feedback asked for measurable targets, business rules,
  the data model, protocol details, conflict feedback, a testing strategy and this plan.
  Changes that came out of it: the owner is stored only as a membership row (not also
  `boards.owner_id`), columns are fixed for this version, every socket event is
  acknowledged with one error format, a new `accessChanged` event handles losing access,
  and RBAC moved after the MVP (the brief already ranks it below the eight requirements).
- **M1 (backend foundation).** Delivered config validation, JSON logging with correlation
  ids, the schema, auth, boards / members / cards REST, and 123 tests (unit + e2e on real
  Postgres, 99% line coverage). Changes from the plan: moves lock **all columns of the
  board** rather than just the source and target, which is simpler, deadlock-free and fast
  enough at this scale (ADR 0004). `bcryptjs` (pure JavaScript) is used instead of the
  native `bcrypt`, to avoid native builds in Docker and on Windows. JWT checks use a small
  custom guard instead of Passport, and the same token check will serve the socket
  handshake. Learned: pino-http only adds the request id to log lines when told to
  (`customProps`), which was caught by reading real log output, not by tests. A logging
  test is added in M6.
- **M2 (real-time core).** Delivered the Socket.IO gateway: JWT handshake, join / leave,
  the four card events with acknowledgements, broadcasts to everyone but the sender, and
  REST changes broadcast the same way. 154 tests in total; the real-time e2e suite covers
  risks 1–8 and 11 with real sockets. Changes from the plan: **presence was pulled forward
  from M6**, because the join acknowledgement already needed the list of viewers.
  Deleting a board now sends `accessChanged: null` and empties its room. Learned: an
  unbound `emitWithAck` loses `this` (a test-helper bug, not a server bug), and
  `@InjectPinoLogger` depends on module import order, so the gateway injects `PinoLogger`
  and sets its context instead.
- **M3 (frontend, MVP reached).** Delivered login / register, the board list, and the
  board page: drag-and-drop with `@dnd-kit` (mouse and keyboard), live updates, optimistic
  moves with undo, presence, a reconnecting banner, the card dialog with the "someone else
  updated this card" banner, and the members panel. 63 frontend tests (98% line coverage).
  Checked by hand in the browser: a second user's changes appear live, and after stopping
  the API, writing to the database directly and restarting the API, the client
  reconnected and showed the change. Problems found and fixed: (1) a broadcast arriving
  while a board load was in flight could be overwritten by the older response, so the
  client now cancels and restarts that load; (2) on the first load React Query reuses the
  running request instead of starting a new one, so "reload" always cancels first; (3)
  logging in as someone else in another tab would have mixed two accounts, so the tabs
  now follow each other through the `storage` event; (4) Node 26's own `localStorage`
  global hid jsdom's in tests. The React lint rules also caught state set inside
  effects, `Date.now()` during render and refs read during render; each was fixed in the
  code, not silenced.
- **M4 (roles and membership).** Delivered changing a member's role and removing a member
  (owner only, the owner protected), each followed by `accessChanged` to the affected
  user, and the members panel with role pickers and a two-step Remove. The permission
  matrix test grew to 11 actions × 4 roles. New real-time tests prove that a removed
  member stops receiving updates and can't rejoin, and that a lowered role applies to the
  very next event. 166 API tests and 65 frontend tests. No surprises: putting the role
  check in one service in M1 meant M4 only added endpoints and UI.
- **M5 (operational readiness).** Delivered `/health` (Terminus, a Postgres check with a
  2-second timeout, `503` with the reason), `/metrics` (prom-client: HTTP latency and error
  counts by route pattern, socket event latency and failures, open connections, Node
  defaults), multi-stage Dockerfiles (the API runs as a non-root user and migrates on
  start; the client is served by nginx, which also forwards `/api` and the WebSocket
  upgrade), a one-command `docker compose up`, a GitHub Actions pipeline (format, lint,
  typecheck, both coverage gates, images built on every PR and pushed to GHCR from
  `main`), a demo seed script, and `docs/operations.md`. Found by running the real image:
  knex records migration file names **with their extension**, so a database migrated
  from source (`.ts`) looked "corrupt" to the built image (`.js`). A small migration
  source now records names without the extension, and the two local databases were
  updated in place. Nest also answers unknown paths with a catch-all route, which the
  metrics now count as `unmatched` instead of creating a label per URL.
- **M6 (hardening and docs).** Delivered a logging test (log lines are JSON, carry the
  correlation id and contain no passwords or tokens), two Playwright tests with three
  people in separate browser contexts on the real Docker stack (live create and drag, a
  viewer who can't edit, a removed member sent back to their boards), a CI job that runs
  them, the load test (all targets met: broadcast p95 14 ms against 250 ms, board load
  p95 9 ms against 300 ms, every client received every event), and the final draw.io
  diagrams (architecture, move flow, data model, CI/CD). Presence and conflict notices,
  planned for M6, had already landed in M2 and M3. Nothing was cut from the plan.
- **After M6 (found while preparing the slides).** Screenshots of a real conflict showed a
  stuck drag preview: when someone else moved a card a moment after you dropped it, the
  drop animation lost its target and the preview stayed on screen, covering another card.
  Fixed by turning off the drop animation. The screenshot script reproduces it every
  time before the fix and never after. A new Playwright test covers the conflict flow
  (notice shown, exactly one copy of the card), although the timing that triggers the
  bug was not reproducible there.
- **After M6 (visual pass).** The UI worked but looked bare, so it got a restrained
  refresh without changing any behaviour: the Inter font is now bundled (before, the
  stylesheet asked for it but nothing loaded it), Unicode symbols (⋮⋮, ×, ←) became inline
  SVG icons, people show as coloured initials (same colour in the header, presence list
  and members panel), columns carry a stage dot, and the colour, border, shadow and
  focus tokens were reworked. One side effect for tests: without the leading "+", the
  add-card button's name is "Add a card", which Playwright also matches inside a card
  titled "Add a card colour picker", so the browser tests now match it exactly.
- **After M6 (UI details, frontend only).** The board looked empty, so it now shows more
  of the data it already had, with no API changes: each card previews its description
  and says how long ago it changed; the dialog shows created and changed dates,
  character counters, and saves with Ctrl+Enter; the board header gets a filter box, a
  "5 of 9 cards done" bar and a member count; the app header shows a Live / Offline
  pill; and when someone else adds, moves or edits a card it glows for four seconds with
  their initials (the socket events already said who). The members panel floats over
  the board instead of squeezing it, columns size to their own cards, pages load with
  placeholder shapes, and each browser tab names its page.
- **After M6 (card creator).** `cards.created_by` had been stored since M1 but never
  sent. Cards now carry `createdBy: { id, name }` (null if the account is gone): the
  board query joins `users`, create uses the caller and update looks the creator up,
  so REST responses and the socket broadcasts all include it. Each card shows its
  creator's initials in the top-right corner, and the demo seed now splits its cards
  between Alice and Bob so more than one face appears.
- **After M6 (live board list).** Trying the demo with two people showed that a board
  someone was just added to appeared in their list only after a refresh: adding a member
  sent no event, and the board list didn't listen for any. Adding a member now sends
  `accessChanged` to that user's personal room, as role changes and removals already did,
  and an open board list loads itself again on it. Covered by an API and a frontend test.
- **After M6 (rename and delete a board).** The API could already rename and delete a
  board, but the UI had no way to do either. The owner now has a Settings dialog on the
  board for both, with a confirmation before deleting. A delete used to be announced only
  in the board's room, so a member looking at their board list kept seeing it: it now
  goes to every member's personal room. A new `boardRenamed` event does the same for the
  name. Covered by unit, API and frontend tests.
