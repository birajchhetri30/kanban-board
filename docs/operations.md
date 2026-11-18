# Operations

How to run the system, check that it's healthy, find out what it's doing, and how changes
get built and shipped.

## Running it

| Goal                     | Command                                                                                | Result                                         |
| ------------------------ | -------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Whole stack in Docker    | `docker compose up --build`                                                            | App on http://localhost:8080, API on port 3000 |
| Development (hot reload) | `npm run db:up`, `npm run db:migrate`, then `npm run dev:api` and `npm run dev:client` | App on http://localhost:5173                   |
| Stop / wipe data         | `docker compose down` / `docker compose down -v`                                       | `-v` also deletes the database volume          |

The Docker setup works without a `.env` file, using local defaults. To change ports,
credentials or the JWT secret, copy `.env.example` to `.env`. **Always set your own
`JWT_SECRET` outside your laptop.**

```mermaid
flowchart LR
    B[Browser] -->|":8080"| N[client container<br/>nginx: static files]
    N -->|"/api/* → /*"| A[api container<br/>NestJS + Socket.IO]
    N -->|"/socket.io (upgrade)"| A
    A --> P[(postgres container)]
    O[Operator / Prometheus] -->|":3000/health, /metrics"| A
```

- The browser only talks to nginx, so REST and sockets share one origin: no CORS
  problems in production.
- The api container **applies pending migrations on start**, then starts the server.
- Start-up order is enforced by health checks: Postgres healthy → api healthy (its
  `/health` answers) → client starts.

## Configuration

All configuration is environment variables, checked at start-up: the API refuses to
start if one is missing or invalid, and the log says which.

| Variable         | Default (Docker)                 | Meaning                                     |
| ---------------- | -------------------------------- | ------------------------------------------- |
| `DATABASE_URL`   | points at the `postgres` service | Postgres connection string                  |
| `JWT_SECRET`     | local-only placeholder           | Signs access tokens, at least 32 characters |
| `JWT_EXPIRES_IN` | `12h`                            | Access token lifetime                       |
| `LOG_LEVEL`      | `info`                           | `fatal` … `trace`, or `silent`              |
| `CORS_ORIGIN`    | `http://localhost:8080`          | Where the web client is served from         |
| `PORT`           | `3000`                           | API port inside the container               |

## Health

`GET /health` checks that the API can run `SELECT 1` on Postgres (2-second timeout).

- `200 {"status":"ok","info":{"database":{"status":"up"}}}`: healthy.
- `503 {"status":"error","error":{"database":{"status":"down","message":"…"}}}`: the
  API is up but can't use the database. Docker marks the container unhealthy, and a
  load balancer would stop sending it traffic.

## Metrics

`GET /metrics` returns Prometheus text format.

| Metric                          | Type      | Labels                      | Answers                                            |
| ------------------------------- | --------- | --------------------------- | -------------------------------------------------- |
| `http_request_duration_seconds` | histogram | `method`, `route`, `status` | How fast are requests? (p50 / p95 per route)       |
| `http_request_errors_total`     | counter   | `method`, `route`, `status` | How many requests fail, and where?                 |
| `socket_event_duration_seconds` | histogram | `event`, `outcome`          | How fast are card changes handled?                 |
| `socket_event_errors_total`     | counter   | `event`, `outcome`          | How many socket events are rejected or fail?       |
| `socket_connections`            | gauge     |                             | How many clients are connected right now?          |
| `process_*`, `nodejs_*`         | various   |                             | CPU, memory, event-loop lag (default Node metrics) |

`route` is the route pattern (`/boards/:boardId`), never the real URL, so the number of
label values stays small however many boards exist. Unknown paths are counted as
`unmatched`.

Example queries:

```promql
# p95 latency per route over 5 minutes
histogram_quantile(0.95, sum by (le, route) (rate(http_request_duration_seconds_bucket[5m])))

# share of socket events rejected
sum(rate(socket_event_errors_total[5m])) / sum(rate(socket_event_duration_seconds_count[5m]))
```

## Logs

Every log line is one JSON object on stdout (pino), so `docker compose logs api` can be
piped into any log tool.

- **HTTP:** each request gets a `correlationId`. It's taken from an incoming
  `x-correlation-id` header if present, otherwise a new UUID. It's returned in the
  `x-correlation-id` response header and in every error body.
- **WebSocket:** each event gets its own `correlationId`, plus `event`, `userId` and
  `socketId`. It's returned in error acknowledgements.
- Passwords, tokens and `Authorization` headers are never logged.

**Tracing a problem a user reports:** the error they see carries a correlation id. Search
the logs for it:

```bash
docker compose logs api | grep '"correlationId":"<id>"'
```

That shows every line written while handling that one request or event, including the
stack trace of an unexpected error.

## CI/CD

![CI/CD pipeline](diagrams/ci-cd.drawio.svg)

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`:

```mermaid
flowchart LR
    Q[quality<br/>format · lint · typecheck] --> I
    A[api tests<br/>unit + e2e on Postgres<br/>coverage ≥ 90%] --> I
    C[client tests<br/>coverage ≥ 80%] --> I
    I[images<br/>build api + client] -->|main only| G[(GHCR<br/>:sha and :latest)]
```

- The three checks run in parallel. The image job needs all three to pass.
- The coverage thresholds live in each package's Vitest config, so the test command
  itself fails when coverage drops.
- Images are built for every pull request (so a broken Dockerfile is caught) but
  **pushed only from `main`**, to `ghcr.io/<owner>/kanban-board-api` and
  `…-client`, tagged with the short commit SHA and `latest`.
