# Krikbuzz Live backend

Real-time cricket match centre API built with NestJS, MongoDB, Redis, BullMQ,
WebSockets, and optional Groq/Gemini providers.

## Architecture

- **API:** NestJS REST controllers under `/api`, request validation, JWT auth,
  rate limits, readiness checks, Prometheus metrics, and the `/ws` WebSocket
  endpoint.
- **MongoDB:** Source of truth for matches, deliveries, predictions, chat,
  summaries, and the transactional outbox. Transactions require a replica set.
- **Redis:** WebSocket pub/sub, ball payload cache/high-water hints, distributed
  rate limits, BullMQ storage, and simulator lease coordination.
- **Outbox publisher:** Polls committed MongoDB events and publishes/enqueues
  them. Unpublished events remain retryable; MongoDB delivery history is the
  recovery source.
- **Workers:** BullMQ commentary and innings-summary processors run in the API
  process by default. Set `WORKER_MODE=false` to disable them or `true` to
  enable them explicitly (including in tests).
- **AI:** Groq first and Gemini second. Provider output is validated against
  match facts. Commentary and summaries have deterministic factual fallbacks;
  chat moderation fails closed if neither provider is available. Ask can answer
  supported questions deterministically without an AI provider.

## Requirements and local setup

Requirements: Node.js 20+, npm, MongoDB running as a replica set, and Redis 7+.
MongoDB Atlas replica-set connection strings are supported; allowlist the API
and worker egress addresses. Local standalone MongoDB is insufficient because
write transactions are used. Redis must be reachable from both processes.
Set `GROQ_API_KEY` and `GEMINI_API_KEY` to enable provider failover; either key
may be omitted, with the fallback behavior described below.

For production, use managed MongoDB with replica-set support and managed Redis
7+ services. Do not run the API or worker against a standalone MongoDB or
Redis 5.x instance.

In PowerShell, copy the template and create a strong JWT key:

```powershell
Copy-Item .env.example .env
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 48
$rng.GetBytes($bytes)
$env:JWT_SECRET = [Convert]::ToBase64String($bytes)
$rng.Dispose()
```

Keep the generated value in the current shell or a secret manager; do not print
or commit it. Fill in MongoDB, Redis, CORS, and optional AI provider settings.

## Cloud deployment

Configure these variables in the API cloud service (a separate worker service
is optional):

- MongoDB: `MONGODB_URI` and `MONGODB_DB` for a replica set or Atlas cluster.
- Redis: `REDIS_URL` for Redis 7+; all API/worker processes must share it.
- Auth: `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_ISSUER`, `JWT_AUDIENCE`.
- Browser: exact HTTPS origins in `CORS_ORIGINS` and `WS_ALLOWED_ORIGINS`.
- AI: `GROQ_API_KEY` and/or `GEMINI_API_KEY`.
- Runtime: `WORKER_MODE` defaults to enabled in the API process. For a separate
  worker deployment, set it to `false` on the API and `true` on the worker.

GitHub Actions integration/E2E runs use repository secrets
`TEST_MONGODB_URI` and `TEST_REDIS_URL`. Use isolated cloud test databases and
do not point them at production data.
Install and start the API:

```sh
npm install
npm run build
npm run seed
npm run dev
```

For production, build once and run the compiled entry points:

```sh
npm run build
npm run seed
npm run start
```

For development, workers run in the API process by default. To run them
separately instead, use these two terminals:

```powershell
# API
$env:WORKER_MODE = 'false'
npm run dev

# Worker
$env:WORKER_MODE = 'true'
npm run dev:worker
```

Create an admin using the CLI. Configure the `ADMIN_BOOTSTRAP_*` values or
answer the prompts (passwords must be at least 12 characters):

```sh
npm run admin:bootstrap
```

Seed creates the `demo` match once and preserves its history on later runs:

```sh
npm run seed
```

## Environment variables

Copy `.env.example` to `.env`. MongoDB, Redis, and `JWT_SECRET` are required.
AI keys are optional; never put production values in `.env.example`.

| Variable                    | Default                | Purpose                                                               |
| --------------------------- | ---------------------- | --------------------------------------------------------------------- |
| `NODE_ENV`                  | `development`          | `development`, `test`, or `production`                                |
| `PORT`                      | `3000`                 | HTTP port                                                             |
| `PUBLIC_API_URL`            | empty                  | Public API URL for deployment references                              |
| `MONGODB_URI`               | required               | MongoDB Atlas/local replica-set URI                                   |
| `MONGODB_DB`                | `krikbuzz`             | Database name                                                         |
| `MONGO_MAX_POOL`            | `20`                   | MongoDB connection pool size                                          |
| `MONGO_SERVER_SELECTION_MS` | `8000`                 | MongoDB server-selection timeout                                      |
| `REDIS_URL`                 | required               | Redis 7+ URL shared by API and worker                                 |
| `REDIS_MAX_POOL`            | `30`                   | Reserved Redis connection-pool setting                                |
| `JWT_SECRET`                | required               | At least 32 characters                                                |
| `JWT_EXPIRES_IN`            | `1h`                   | JWT lifetime                                                          |
| `JWT_ISSUER`                | `krikbuzz`             | JWT issuer                                                            |
| `JWT_AUDIENCE`              | `krikbuzz-api`         | JWT audience                                                          |
| `CORS_ORIGINS`              | empty                  | Comma-separated browser origins for HTTP CORS                         |
| `GROQ_API_KEY`              | empty                  | Optional Groq key                                                     |
| `GROQ_MODEL`                | `llama-3.1-8b-instant` | Groq model                                                            |
| `GEMINI_API_KEY`            | empty                  | Optional Gemini key                                                   |
| `GEMINI_MODEL`              | `gemini-1.5-flash`     | Gemini model                                                          |
| `AI_TIMEOUT_MS`             | `4000`                 | Per-provider timeout                                                  |
| `AI_TOTAL_DEADLINE_MS`      | `9000`                 | Total AI request deadline                                             |
| `AI_MAX_RETRIES`            | `1`                    | Retries per provider                                                  |
| `AI_CONCURRENCY`            | `4`                    | Per-process AI concurrency                                            |
| `SIMULATOR_ENABLED`         | `true`                 | Enable the simulator scheduler                                        |
| `SIMULATOR_INTERVAL_MS`     | `1000`                 | Simulator tick interval; runtime caps it at 1000 ms                   |
| `SIMULATOR_SEED`            | `1`                    | Deterministic simulator seed                                          |
| `SIMULATOR_LEASE_SECONDS`   | `15`                   | Distributed simulator lease lifetime                                  |
| `CHAT_RATE_LIMIT`           | `5`                    | Allowed chat posts per user/match window                              |
| `CHAT_RATE_WINDOW_SECONDS`  | `10`                   | Chat rate-limit window                                                |
| `WS_HEARTBEAT_MS`           | `30000`                | WebSocket ping and reconciliation base interval                       |
| `WS_MAX_BUFFERED_BYTES`     | `1048576`              | WebSocket maximum inbound payload size                                |
| `WS_MAX_CONNECTIONS`        | `5000`                 | Maximum connections per API process                                   |
| `WS_REPLAY_BATCH`           | `200`                  | MongoDB replay batch size                                             |
| `WS_ALLOWED_ORIGINS`        | empty                  | Optional comma-separated browser origins for WS                       |
| `ASK_RATE_LIMIT`            | `10`                   | Ask requests allowed per IP window                                    |
| `ASK_RATE_WINDOW_SECONDS`   | `60`                   | Ask rate-limit window                                                 |
| `OUTBOX_POLL_MS`            | `500`                  | Outbox poll interval                                                  |
| `OUTBOX_BATCH`              | `100`                  | Outbox batch size                                                     |
| `WORKER_MODE`               | `auto`                 | Workers run in the API process except in tests; `false` disables them |
| `LOG_LEVEL`                 | `info`                 | Pino level: fatal, error, warn, info, debug, trace                    |
| `ADMIN_BOOTSTRAP_EMAIL`     | empty                  | Optional admin CLI input                                              |
| `ADMIN_BOOTSTRAP_PASSWORD`  | empty                  | Optional admin CLI input                                              |
| `ADMIN_BOOTSTRAP_NAME`      | empty                  | Optional admin CLI input                                              |

`WS_ALLOWED_ORIGINS` left empty permits browser origins; set it in production.
HTTP CORS with an empty `CORS_ORIGINS` disables cross-origin browser access.

## API and Swagger

Swagger UI: `http://localhost:3000/api/docs`

All paths below include the `/api` prefix:

| Method | Path                           | Auth   | Description                           |
| ------ | ------------------------------ | ------ | ------------------------------------- |
| `GET`  | `/health`                      | Public | Liveness (`{"status":"ok"}`)          |
| `GET`  | `/health/live`                 | Public | Liveness alias                        |
| `GET`  | `/health/ready`                | Public | MongoDB + Redis ping                  |
| `GET`  | `/metrics`                     | Public | Prometheus text metrics               |
| `POST` | `/auth/signup`                 | Public | Create fan and return `{token,user}`  |
| `POST` | `/auth/login`                  | Public | Login and return `{token,user}`       |
| `POST` | `/auth/me`                     | Bearer | Authenticated token check             |
| `GET`  | `/users/me`                    | Bearer | Current user                          |
| `GET`  | `/matches`                     | Public | Match list                            |
| `GET`  | `/matches/:id`                 | Public | Match snapshot                        |
| `GET`  | `/matches/:id/balls?since=N`   | Public | Deliveries where `seq > N`, ascending |
| `GET`  | `/matches/:id/scorecard`       | Public | Match scorecard                       |
| `GET`  | `/matches/:id/commentary`      | Public | Recent commentary                     |
| `GET`  | `/matches/:id/commentary/:seq` | Public | Commentary for a delivery             |
| `GET`  | `/matches/:id/innings-summary` | Public | Innings summaries                     |
| `POST` | `/matches/:id/simulate`        | Admin  | Advance one delivery (202)            |
| `POST` | `/matches/:id/predictions`     | Bearer | Predict next-over run bucket          |
| `GET`  | `/matches/:id/predictions/me`  | Bearer | Current user's predictions            |
| `GET`  | `/matches/:id/leaderboard`     | Public | Match leaderboard                     |
| `POST` | `/matches/:id/chat`            | Bearer | Moderated chat post                   |
| `GET`  | `/matches/:id/chat?before=ID`  | Public | Cursor-paginated chat history         |
| `POST` | `/matches/:id/ask`             | Public | Ask a grounded match question         |

Example requests (replace `<TOKEN>` with the login token):

```sh
curl.exe http://localhost:3000/api/health
curl.exe http://localhost:3000/api/health/live
curl.exe http://localhost:3000/api/health/ready
curl.exe -X POST http://localhost:3000/api/auth/signup -H "Content-Type: application/json" -d "{\"email\":\"fan@example.test\",\"password\":\"StrongPassword123!\",\"name\":\"Fan\"}"
curl.exe -X POST http://localhost:3000/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"fan@example.test\",\"password\":\"StrongPassword123!\"}"
curl.exe http://localhost:3000/api/users/me -H "Authorization: Bearer <TOKEN>"
curl.exe -X POST http://localhost:3000/api/auth/me -H "Authorization: Bearer <TOKEN>"
curl.exe http://localhost:3000/api/matches
curl.exe http://localhost:3000/api/matches/demo
curl.exe "http://localhost:3000/api/matches/demo/balls?since=0"
curl.exe http://localhost:3000/api/matches/demo/scorecard
curl.exe http://localhost:3000/api/matches/demo/commentary
curl.exe http://localhost:3000/api/matches/demo/commentary/1
curl.exe http://localhost:3000/api/matches/demo/innings-summary
curl.exe -X POST http://localhost:3000/api/matches/demo/simulate -H "Authorization: Bearer <ADMIN_TOKEN>"
curl.exe -X POST http://localhost:3000/api/matches/demo/predictions -H "Authorization: Bearer <TOKEN>" -H "Idempotency-Key: prediction-001" -H "Content-Type: application/json" -d "{\"innings\":1,\"over\":1,\"bucket\":\"6-10\"}"
curl.exe http://localhost:3000/api/matches/demo/predictions/me -H "Authorization: Bearer <TOKEN>"
curl.exe http://localhost:3000/api/matches/demo/leaderboard
curl.exe -X POST http://localhost:3000/api/matches/demo/chat -H "Authorization: Bearer <TOKEN>" -H "Idempotency-Key: chat-001" -H "Content-Type: application/json" -d "{\"text\":\"What a great over!\"}"
curl.exe "http://localhost:3000/api/matches/demo/chat?before=<CHAT_ID>"
curl.exe -X POST http://localhost:3000/api/matches/demo/ask -H "Content-Type: application/json" -d "{\"question\":\"Who is the top scorer?\"}"
curl.exe http://localhost:3000/api/metrics
```

Signup and login responses have exactly this top-level shape:

```json
{
  "token": "<jwt>",
  "user": {
    "id": "<id>",
    "name": "Fan",
    "email": "fan@example.test",
    "role": "fan"
  }
}
```

`ValidationPipe` rejects unknown fields (including signup `role`) and invalid
types. Request middleware rejects `$`-prefixed and dotted keys recursively in
body, query, and route parameters. Error responses include `statusCode`,
`error`, `message`, and `requestId`; 429 responses include `Retry-After`.

## WebSocket and reconnect

Connect without a JWT:

```text
ws://localhost:3000/ws?matchId=demo&since=0
```

`since` is the last contiguous delivery sequence the client applied. Ball events
contain `seq`, `commitTs`, delivery details, and score. The server sends a
`ready` event after the initial replay handoff; later events are delivered in
sequence order. `commitTs` is captured in the delivery transaction and copied to MongoDB
delivery history, the outbox payload, Redis cache, and WebSocket ball event.
It approximates commit-to-broadcast latency. Load-test latency excludes replay frames received
before `ready`.

Reconnect algorithm:

1. Register the socket in replay mode and subscribe to the match Redis channel.
2. Buffer live ball events arriving during replay.
3. Read the match's committed MongoDB `lastSeq` high-water mark.
4. Read MongoDB deliveries `(since, highWater]` in ascending sequence batches.
5. Drain buffered events in sequence order; fill gaps from MongoDB and dedupe by
   sequence.
6. Switch to live mode. A periodic MongoDB reconciliation recovers missed final
   events even if no later Redis publish arrives.

Redis pub/sub and its ball cache are fast-path aids, not replay authority.
`GET /matches/:id/balls?since=N` also returns every delivery strictly after N,
ascending, without a silent result cap. Large histories should be fetched from
the latest known cursor.

Minimal Node.js client:

```js
const WebSocket = require("ws");
const ws = new WebSocket("ws://localhost:3000/ws?matchId=demo&since=0");
ws.on("message", (raw) => {
  const event = JSON.parse(raw.toString());
  if (event.type === "ball") console.log(event.seq, event.score);
});
```

## Predictions and cricket scoring

- The next over is open for predictions until its first committed delivery.
  The first ball—including a wide or no-ball—locks it.
- Predictions are unique per match, cycle, innings, over, and user. An
  `Idempotency-Key` returns the original result for the same payload and gives
  409 if reused with another payload.
- Over buckets: `0-5`, `6-10`, `11+`. Exact bucket earns 10 points, an adjacent
  bucket earns 3, and a non-adjacent bucket earns 0. All team runs count,
  including extras.
- Completed overs and innings-ending partial overs settle transactionally and
  idempotently; partial overs use the runs scored in the completed portion.
- Six legal deliveries complete an over. Wides and no-balls do not count as
  legal balls; byes and leg-byes do. A no-ball adds one penalty run plus bat
  runs. Byes and leg-byes count to the team but not the bowler.
- The simulator uses a seeded deterministic sequence and a 20-over limit for
  each of two innings in a cycle. Delivery sequence numbers keep increasing
  across innings and cycle rollovers; history is retained.

## AI grounding and chat

- AI prompts contain only the factual delivery/score snapshot or computed match
  facts. Commentary and summaries reject unsupported numbers and output
  structure; invalid/unavailable provider output uses deterministic factual
  text.
- Innings summaries contain exactly three highlights.
- Ask supports score, run rate, overs, wickets, batting/bowling, top scorer,
  most wickets, and boundaries. Unsupported questions get a deterministic
  “not enough match data” response. Candidate AI answers must stay within the
  deterministic answer's facts.
- Chat is moderated before persistence/publication. Moderation failure returns
  503; rejected content returns 422 and is not stored. Chat allows five posts
  per user/match every ten seconds by default. Chat and predictions support
  `Idempotency-Key`.

## Tests and verification commands

```sh
npm test -- --runInBand
npm run test:contract
npm run test:integration
npm run test:e2e
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Integration/e2e suites use real MongoDB transactions and Redis. Configure
`TEST_MONGODB_URI` to a disposable replica set and `TEST_REDIS_URL` to a
disposable Redis instance before running them; the suite uses a unique
`krikbuzz_test_*` database. Do not point test variables at production.

The WS load test needs the API, Redis, MongoDB, and a seeded/live `demo` match:

```sh
npm run test:load -- --url ws://localhost:3000/ws --matchId demo --clients 50 --duration 30 --reconnectEvery 5
```

It reports per-client delivery counts, sequence gaps, duplicates, ordering
violations, reconnect count, and p50/p95/p99/max commit-to-receive latency. The
test fails on gaps, duplicates, ordering errors, or p95 above 1000 ms. Keep
client/server clocks synchronized for meaningful absolute latency.

## Deployment

1. Provision MongoDB Atlas (replica set) and Redis; restrict network access to
   the API/worker.
2. Set required secrets and environment values in the deployment platform.
   Never log or commit them.
3. Run migrations/index creation as part of application startup, seed the demo
   match if required, and bootstrap an admin through the CLI.
4. Deploy the API with the default in-process workers. If worker throughput
   later requires scaling separately, set `WORKER_MODE=false` on the API and
   run one or more worker processes with `WORKER_MODE=true`.
5. Route HTTPS and WSS traffic to the API. Configure HTTP CORS and
   `WS_ALLOWED_ORIGINS`; protect `/api/metrics` at the ingress if it should be
   internal-only.
6. Monitor `/api/health/ready`, `/api/metrics`, MongoDB transaction health,
   Redis, outbox backlog, queue depth, AI fallback rate, simulator heartbeat,
   and WebSocket connections.

Useful production commands:

```sh
npm ci
npm run build
npm run seed
npm run start
```

Workers run in the API process unless explicitly disabled. To scale them as a
separate process, disable the in-process workers and start one or more worker
processes with the shared Redis and MongoDB configuration:

```powershell
$env:WORKER_MODE = 'true'
npm run start:worker
```

```sh
WORKER_MODE=true npm run start:worker
```

## Scaling and known limitations

- WebSocket connection limits are **per API process**. 100k connected fans
  require horizontally scaled API/WebSocket nodes, connection-aware load
  balancing, capacity testing, and monitoring. This repository's load script
  exercises 50 clients; it is not evidence of 100k capacity.
- Redis pub/sub broadcasts to each API process; each process serves only its
  own connected sockets. MongoDB remains the replay source after reconnect.
  Redis Cluster behavior is not configured by this implementation.
- Transactions require a MongoDB replica set. A standalone MongoDB instance
  cannot support prediction settlement, simulator commits, or idempotency
  transactions.
- Simulator cricket rules are intentionally simplified: two 20-over innings,
  the supported dismissal/extra types only, and no full real-world tournament
  rules, DLS, or tie-break logic.
- AI providers are optional. If unavailable, Ask uses deterministic answers,
  commentary/summary persist factual fallbacks, and chat moderation fails
  closed with 503.
- Multi-region operation, Redis failover testing, and 100k-client capacity
  validation remain deployment-specific work.

## Troubleshooting walkthroughs

### A. Reconnect after a dropped socket

Persist the last sequence the client applied contiguously, reconnect using
`since=<lastSeq>`, buffer incoming UI changes until `ready`, and apply only
strictly increasing ball sequence numbers. If an event appears missing, fetch
`GET /api/matches/demo/balls?since=<lastSeq>`; MongoDB delivery history is
authoritative.

### B. Explain AI grounding

For a question such as “Who is the top scorer?”, the backend computes the
current answer from the match snapshot and roster. AI may rephrase only using
those facts. Unknown names/numbers fail validation and the deterministic answer
is returned. Commentary and summaries follow the same fact-bound approach.

### C. What breaks when dependencies fail?

- **MongoDB unavailable:** readiness fails; transactional writes and replay
  cannot proceed. Recover MongoDB, then reconnect clients from their last seq.
- **Redis unavailable:** readiness fails; pub/sub, queues, and distributed
  limits degrade. Committed outbox records stay in MongoDB for retry after
  Redis recovers.
- **Both AI providers unavailable:** Ask falls back to computed text,
  commentary/summary use factual fallbacks, and chat moderation rejects the
  request with 503 rather than accepting unmoderated content.
- **Worker unavailable:** queued commentary and summaries wait in BullMQ; check
  Redis, worker health, and queue depth, then restart the worker.
- **Simulator lease/version conflict:** another replica may own the lease or
  have committed first; the next scheduled tick retries without duplicating a
  sequence.
