# 0007. Concurrency: the server decides, last write wins, users are told

- **Status:** Accepted
- **Date:** 2026-11-19
- **Phase:** M2

## Context

Several people edit the same board at once. Sooner or later two changes to the same
card arrive at nearly the same moment: two moves of one card, or two edits of its title.
The system needs a rule that:

- leaves **every client showing the same state as the database**,
- is **predictable** (users and developers can say what will happen),
- is simple enough to build and test in the time available. The brief explicitly rules
  out operational transforms and CRDTs.

The design review also asked what users see when their change is overridden, and why
this rule was chosen.

## Decision

1. **The server is the single source of truth.** Clients never merge state themselves.
   They apply the server's acknowledgement for their own change and the server's
   broadcasts for everyone else's.
2. **Last write wins, in the order the server processes changes.** Card changes on a
   board run one after another, because each transaction locks the board's column rows
   (ADR 0004). The change processed last is the one that sticks, and every client gets
   the broadcasts in that same order.
3. **Every broadcast says who made the change** (`by: { id, name }`), so a client can tell
   its user when someone else's change overrode theirs:
   - a card you moved in the last few seconds is moved by someone else → a short notice,
   - someone updates the card whose edit dialog you have open → a banner before you save,
   - the card you are editing or dragging is deleted → the dialog closes with a message.
4. **Recovery is a reload.** After a reconnect, the client reloads the board over REST
   instead of replaying missed events.

## Alternatives considered

| Option                                                         | Pros                                                                              | Cons                                                                                                  |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Last write wins + notices** (chosen)                         | Simple; predictable; fits drag-and-drop, where the latest intent is usually right | A text edit can replace another edit made a moment earlier (shown to the user, not prevented)         |
| Version check (optimistic concurrency): stale writes get `409` | Nothing is overwritten silently                                                   | More code on both sides; a rejected drag is confusing and rarely worth retrying                       |
| Pessimistic locking ("Bob is editing this card")               | No conflicts at all                                                               | Locks must expire when a tab closes or a connection drops; one user can block others                  |
| Operational transforms / CRDTs                                 | Both users' edits are kept and merged                                             | Far too complex for card fields; out of scope in the brief                                            |
| Event replay on reconnect (server keeps a log per board)       | No reload needed after a short disconnect                                         | Needs a stored event history and per-client tracking; a full board reload is small and always correct |

## Consequences

- Clients can't drift: whatever order changes happen in, the final state everyone sees
  is the database state. The e2e tests check this with concurrent moves from two clients
  and a third client watching.
- Same-card text edits can still overwrite each other. That is accepted, made visible
  with notices, and **the next step if it matters** is a version check on `updateCard`
  only, keeping last write wins for moves.
- Board-level serialization limits how many changes one board can take per second. That
  is far above human editing speed at the target scale, and the M6 load test measures it.
