# Technology choices and trade-offs

Why each main piece of the stack fits this project, what else was considered, and what
the choice costs. Tool versions (Node 26, NestJS 12, Vitest, oxlint) are covered in
[ADR 0002](../ADR/0002-toolchain.md). The decisions with the biggest consequences get
their own ADRs.

## Backend: NestJS

**Why it fits.** The same building blocks work for REST and WebSockets: one guard and one
access service protect both paths, and validation DTOs are shared. Its WebSocket gateways
handle Socket.IO with very little setup. Dependency injection makes services easy to
test with mocks, and its fixed module structure keeps the code organized as it grows.

**Considered instead.** Plain Express with hand-made structure: smaller and less to learn,
but auth, validation and the socket server would each need wiring by hand, twice.

**What it costs.** More concepts to learn (modules, providers, decorators), and more
"framework magic" to understand when debugging.

## Real-time: Socket.IO (over WebSockets)

**Why it fits.** Built-in **rooms** map directly to boards. **Acknowledgements** give each
event a reply (used for the success / error envelope). It **reconnects automatically**
with backoff, and NestJS supports it out of the box.

**Considered instead.**

| Option                      | Why not                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| Raw WebSockets (`ws`)       | Rooms, acks, reconnects and heartbeats would all have to be written by hand                               |
| Server-Sent Events          | Server → client only. Client changes would go over separate HTTP requests, so two channels to keep in sync |
| Polling / long-polling      | Slower updates and wasted requests when nothing changes. Weaker fit for live drag-and-drop               |

The full comparison is in ADR 0005.

**What it costs.** Socket.IO uses its own protocol on top of WebSockets, so a plain
WebSocket client can't talk to the server. Scaling past one API instance needs the Redis
adapter and sticky sessions (out of scope, documented).

## Database: PostgreSQL

**Why it fits.** The data is relational: users, boards, memberships, columns and cards all
reference each other. Postgres gives foreign keys with cascading deletes, transactions
with row locks (needed for safe concurrent moves), and constraints that enforce rules
even if the code has a bug (one owner per board, unique card positions).

**Considered instead.** MongoDB: flexible documents, and a whole board could be one
document. But membership queries ("my boards") and safe concurrent reordering would be
harder, and the rules would rely on code alone.

**What it costs.** Schema changes need migrations. That's acceptable, and it's also a
benefit: the schema history lives in the repo.

## Data access: knex (query builder)

**Why it fits.** The SQL stays visible: what you write is close to what runs, which makes
transactions, `FOR UPDATE` locks and deferred constraints easy to control and explain.
Migrations are built in.

**Considered instead.** An ORM (Prisma, TypeORM): less code for simple CRUD and generated
types, but row locking and raw SQL are less direct, and there's more to learn.

**What it costs.** Mapping between database rows (`snake_case`) and API objects
(`camelCase`) is written by hand, and the result types are declared by hand.

## Auth: JWT (stateless)

**Why it fits.** The same token authenticates REST requests and the socket handshake.
The server doesn't need a session store.

**What it costs.** A token can't be cancelled before it expires. This is limited by a 12-hour
expiry and by checking membership against the database on every request and event, so
removing someone takes effect immediately. Refresh tokens are out of scope.

## Frontend: React + Vite (single-page app)

**Why it fits.** The whole app is behind a login and updates live over a socket, so
server-side rendering adds little. Vite gives a fast dev server and simple builds.

**Considered instead.** Next.js: great for public, SEO-relevant pages and server
rendering, but here it would add a server layer and make the socket connection setup more
complicated, for no benefit.

**What it costs.** No server-side rendering (not needed), and routing and data loading are
set up by hand.

## Server state: TanStack React Query

**Why it fits.** The board is **server state**: data owned by the server that the client
caches. React Query loads and caches it, refetches it after a reconnect, and lets socket
events update the cache directly (`setQueryData`), which also makes optimistic moves and
undoing them straightforward.

**Considered instead.** Redux or Zustand: general-purpose state stores, but caching,
refetching and loading or error states would have to be written by hand.

**What it costs.** Another library to learn, and care is needed so socket updates and
refetches don't overwrite each other (handled by refetching only after a reconnect).

## Drag and drop: @dnd-kit

**Why it fits.** Actively maintained, supports keyboard dragging (accessibility), and has
a sortable-list helper that fits columns of cards.

**Considered instead.** `react-beautiful-dnd`: popular, but deprecated and no longer
maintained.

**What it costs.** Lower level, so moving cards between columns needs a little more code.
