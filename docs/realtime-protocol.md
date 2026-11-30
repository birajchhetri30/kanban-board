# Real-time protocol

How clients and the server talk over Socket.IO: the connection handshake, every event and
its payload, validation and authorization, acknowledgements and errors, and how
conflicts are handled. The event names live in `packages/shared` so the server and the
client can't disagree on them, and the payload types below are added there too.

Why WebSockets instead of polling or SSE is decided in ADR 0005.

## 1. The overall flow

![One card move, end to end](diagrams/realtime-move-flow.drawio.svg)

The same flow as a sequence diagram:

```mermaid
sequenceDiagram
    autonumber
    participant A as Alice (browser)
    participant API as API (NestJS)
    participant DB as Postgres
    participant B as Bob (browser)

    A->>API: GET /boards/:id (JWT)
    API->>DB: board + columns + cards
    API-->>A: board state
    A->>API: connect (auth.token = JWT)
    API-->>A: connected (token valid)
    A->>API: joinBoard {boardId}
    API->>DB: is Alice a member?
    API-->>A: ack {ok: true, presence}
    Note over A,B: Bob has done the same and is in the board's room

    A->>API: moveCard {boardId, cardId, toColumnId, position}
    API->>DB: check role, then move in one transaction
    API-->>A: ack {ok: true, data: authoritative position}
    API-)B: cardMoved {..., by: Alice}
    B->>B: update React Query cache, re-render
```

The client loads the starting state over **REST** and only uses the socket for changes.
That keeps a single way to load a board, which the client also uses after a reconnect.

Two rules close the gaps between loading and listening:

- **Load after joining.** Every time the socket (re)joins a board, the client loads the
  board again. A change made between the first load and the join is therefore never missed.
- **Never keep a load that predates a change.** If a broadcast arrives while a load is in
  flight, that response may have been computed before the change. The client cancels it
  and starts a new load, so the state it keeps always includes the change.

## 2. Connecting

- The client connects with the JWT in the Socket.IO handshake:
  `io(url, { auth: { token } })`.
- The server verifies the token **once, at connection time**. If it's missing, invalid
  or expired, the connection is refused with a `connect_error` whose message is
  `UNAUTHENTICATED`, and the client sends the user to the login page.
- The user's id and name are attached to the socket for the rest of the connection.
- Every event gets a fresh **correlation id** (a UUID) that appears in every log line for
  that event and in any error sent back.

## 3. Common rules for every client → server event

- **Payloads are validated** with the same class-validator DTOs as the REST API. Ids must
  be UUIDs, strings must respect the length limits in
  [requirements.md](requirements.md#4-business-rules-per-operation).
- **Authorization is checked on every event**, against the database, not against
  anything cached on the socket:
  - `joinBoard`, `leaveBoard`: any member.
  - Card events: `editor` or `owner`, and the socket must have joined that board.
  - The card or column in the payload must belong to `boardId`.
- **Every event is acknowledged** using Socket.IO's acknowledgement callback, with one
  envelope:

```ts
type Ack<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; correlationId: string } };

type ErrorCode =
  | 'UNAUTHENTICATED' // no valid token (only at connect)
  | 'FORBIDDEN' //       a member, but the role doesn't allow it
  | 'NOT_FOUND' //       board/card doesn't exist, or the user isn't a member
  | 'VALIDATION_FAILED' // payload has the wrong shape or breaks a rule
  | 'INTERNAL'; //        unexpected server error (details only in the logs)
```

- The **sender learns the result from the ack**. The **broadcast goes to everyone else**
  in the board's room (`socket.to(room)`), so the sender never applies a change twice.
- A failed event changes nothing in the database and never closes the connection.

## 4. Events

Shared types:

```ts
type UserRef = { id: string; name: string };
type Card = {
  id: string;
  columnId: string;
  title: string;
  description: string;
  position: number;
  createdBy: UserRef | null; // null if that account was deleted
  createdAt: string; // ISO 8601
  updatedAt: string;
};
type Role = 'owner' | 'editor' | 'viewer';
```

### Client → server

| Event        | Payload                                                    | Who        | Ack data                                                                   |
| ------------ | ---------------------------------------------------------- | ---------- | -------------------------------------------------------------------------- |
| `joinBoard`  | `{ boardId }`                                              | Any member | `{ presence: UserRef[] }`                                                  |
| `leaveBoard` | `{ boardId }`                                              | Any member | `{}`                                                                       |
| `createCard` | `{ boardId, columnId, title, description? }`               | Editor+    | `{ card: Card }`                                                           |
| `moveCard`   | `{ boardId, cardId, toColumnId, position }`                | Editor+    | `{ cardId, fromColumnId, toColumnId, position }` (position after clamping) |
| `updateCard` | `{ boardId, cardId, title?, description? }` (at least one) | Editor+    | `{ card: Card }`                                                           |
| `deleteCard` | `{ boardId, cardId }`                                      | Editor+    | `{ cardId }`                                                               |

### Server → client

| Event           | Payload                                                       | Sent to                                                                     |
| --------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `cardCreated`   | `{ card, by: UserRef }`                                       | Board room, except the sender                                               |
| `cardMoved`     | `{ cardId, fromColumnId, toColumnId, position, by: UserRef }` | Board room, except the sender                                               |
| `cardUpdated`   | `{ card, by: UserRef }`                                       | Board room, except the sender                                               |
| `cardDeleted`   | `{ cardId, columnId, by: UserRef }`                           | Board room, except the sender                                               |
| `presence`      | `{ boardId, users: UserRef[] }`                               | Board room, whenever someone joins or leaves                                |
| `accessChanged` | `{ boardId, role: Role \| null }`                             | Only the affected user's sockets (every member's when the board is deleted) |
| `boardRenamed`  | `{ boardId, name }`                                           | Every member's sockets                                                      |

- `by` says who made the change. The client uses it for conflict notices and for
  messages like "deleted by Bob".
- `accessChanged` with a role means the user was added to the board or their role changed:
  an open board switches to or from read-only. With `null`, the user was removed or the
  board was deleted: the server takes their sockets out of the room, and the client goes
  back to the board list. In every case an open board list loads itself again over REST.
- Renaming and deleting a board are REST calls (owner only). Both are announced to the
  personal room of **every member**, whether they're viewing the board or not, so an open
  board shows the new name or closes, and an open board list loads itself again. The
  member ids are read before a delete, because the memberships are deleted with the board.
- Card changes made through the **REST API** go through the same service and are
  broadcast in the same way (to the whole room, since there's no sending socket).

## 5. Concurrency and conflict feedback

### The rule: the server decides, last write wins

The database is the single source of truth. When two changes to the same card arrive
close together, the server applies them **in the order it receives them**. Moves on the
same column are serialized by a row lock (see [data-model.md](data-model.md#how-card-ordering-works)),
so "the order it receives them" is well defined, and every client gets the result of each
change in that same order.

### Why this rule

| Option                                                                                          | Good                                                                                                               | Bad                                                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| **Last write wins** (chosen)                                                                    | Simple to build, test and explain. Always predictable. Fits moves well: the latest intent is usually the right one | A text edit can overwrite someone else's edit made a moment earlier                   |
| Version check (optimistic concurrency): reject a stale write with `409` and make the user retry | Nothing is ever overwritten silently                                                                               | More code on both sides. Annoying for drag-and-drop, where a retry rarely makes sense |
| Automatic merging (OT / CRDT)                                                                   | Edits from both users are kept                                                                                     | Far too complex for the value here. Explicitly out of scope in the brief              |

Conflicts on the **same card within the same second** are rare on a team board, and moves
are the most common change. The real cost is the text-edit case, so it gets extra
feedback (below). If that proves to be a problem, the next step is adding a version check
to `updateCard` only, keeping last write wins for moves.

### Feedback when your change is overwritten

The user should never wonder why their card jumped. Because every broadcast carries `by`:

1. **Moves.** The client remembers the cards it moved in the last 5 seconds. If a
   `cardMoved` from someone else arrives for one of them, the card moves to the server's
   position and a small notice says: _"Bob moved 'Fix login' after you."_
2. **Edits.** If someone else's `cardUpdated` arrives while you have that card's edit
   dialog open, the dialog shows a banner: _"Bob just updated this card. Saving will
   replace their changes."_ with a button to load their version.
3. **Deletes.** If the card you're editing or dragging is deleted, the dialog closes or
   the drag is cancelled, with _"Bob deleted this card."_

## 6. Moving a card from the user's side (optimistic update)

```mermaid
sequenceDiagram
    participant UI as Alice's board UI
    participant Cache as React Query cache
    participant API as API

    UI->>Cache: drop card: move it in the cache right away
    UI->>API: moveCard (with ack)
    alt ack ok
        API-->>UI: {ok: true, data: final position}
        UI->>Cache: apply the server's position (it may differ after clamping)
    else ack error
        API-->>UI: {ok: false, error}
        UI->>Cache: put the card back (undo)
        UI->>UI: show the error message
    end
```

The card moves on screen as soon as it's dropped, so the board feels instant. The ack
then either confirms the move (with the server's final position) or the move is undone
and the error is shown.

## 7. Reconnecting

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API

    Note over C,API: connection drops (Wi-Fi, laptop sleep, API restart)
    C-xAPI: disconnected: board shows "Reconnecting…"
    C->>API: Socket.IO retries automatically (backoff)
    API-->>C: connected (JWT checked again)
    C->>API: joinBoard {boardId}
    C->>API: GET /boards/:id (refetch)
    API-->>C: current state replaces the cache
    Note over C: any events missed while offline no longer matter
```

The server doesn't replay missed events. A full reload of one board is small and always
correct, which is simpler than storing an event history and tracking what each client
has seen.
