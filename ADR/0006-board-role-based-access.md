# 0006. Per-board roles (owner, editor, viewer), checked on every request and event

- **Status:** Accepted
- **Date:** 2026-11-19
- **Phase:** M4

## Context

Boards are shared, and not everyone on a board should be able to do everything. Some
people only need to watch (a manager following progress), some need to move and edit
cards, and one person needs to control who is on the board. The brief asks for roles
enforced on **both** the REST API and the WebSocket events.

Two things make this harder than a normal REST app:

- A socket stays open for hours. A role checked once at connection time would be stale
  after the owner changes it.
- The same action (for example, moving a card) can arrive through REST or through a socket
  event, so the rules must not be written twice.

## Decision

- **Roles are per board**, stored on the membership row: `board_members.role` is
  `owner`, `editor` or `viewer`. The same person can be an owner on one board and a viewer
  on another. The full matrix is in
  [docs/requirements.md §3](../docs/requirements.md#3-roles-and-permissions).
- **Exactly one owner per board:** the creator. It is enforced by a partial unique index,
  and the owner can't be demoted or removed (no ownership transfer in this version).
- **One access service** (`BoardAccessService.requireRole`) answers "may this user do this
  on this board?". The REST side uses it through a guard and a `@Roles()` decorator. The
  gateway calls it at the start of every event.
- **Checked against the database every time**, never cached in the JWT or on the socket.
  A role change or removal therefore applies to the user's very next action.
- **Non-members get `404`, members without the right role get `403`.** Outsiders can't
  tell whether a board exists.
- **Users are told right away.** A role change sends `accessChanged { role }` to that
  user's sockets, so their UI switches to or from read-only. Being added sends the same
  event, so the board appears in their open board list. A removal sends
  `accessChanged { role: null }` and takes their sockets out of the board's room, so they
  stop receiving updates immediately. Deleting a board sends that to every member, whether
  they're viewing it or not, and renaming one sends them `boardRenamed`.

## Alternatives considered

| Option                                           | Pros                                                  | Cons                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Per-board roles, checked per action** (chosen) | Always up to date; one code path for REST and sockets | One small database query per action (an indexed primary-key lookup)                            |
| Roles inside the JWT                             | No database query to authorize                        | Stale until the token expires (12 h); the token grows with every board; no way to revoke early |
| Role cached on the socket at join time           | No query per event                                    | Stale after a change, so the server would also have to find and update every affected socket   |
| Global roles (admin / user)                      | Simplest                                              | Doesn't fit shared boards: access depends on the board, not on the person                      |
| Fine-grained permissions (per action, per user)  | Maximum flexibility                                   | Much more to build, test and explain; three roles cover every case in the brief                |

## Consequences

- Every protected request and socket event costs one primary-key lookup on
  `board_members`. That's cheap at this scale, and it's what makes revocation immediate.
- The permission matrix is tested cell by cell (`test/permissions.e2e-spec.ts`), and the
  socket path has its own tests for viewers, removal while connected, and role changes
  while connected.
- Ownership transfer and "leave board" are left out. Both would be small additions on
  top of the same service.
