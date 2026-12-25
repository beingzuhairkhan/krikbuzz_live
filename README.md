# Krikbuzz Live

A live cricket match centre for ball-by-ball scores, predictions, chat, commentary and match-aware questions.

## Live links

- Frontend: https://krikbuzz-live-lake.vercel.app
- API: https://krikbuzz-live-1-6pp9.onrender.com
- GitHub: https://github.com/beingzuhairkhan/krikbuzz_live

## Demo and admin access

- Evaluator fan: `demo.fan@krikbuzz.live` / `KrikbuzzDemo2026!` (fan role; can predict, chat and ask questions).
- Admin email: `zuhair@gmail.com`. Its password is managed privately with `ADMIN_BOOTSTRAP_PASSWORD` on the API host and is not published here.

## Tech stack

- Next.js 16, React 19, TypeScript, CSS variables, TanStack Query, Zustand and Framer Motion.
- NestJS, Node.js, MongoDB/Mongoose, Redis, BullMQ, native WebSockets and Jest.
- Vercel hosts the frontend; Render hosts the API. MongoDB and Redis are external managed services.

## Feature status

| Area | Status | What it does / current limit |
|---|---|---|
| M1 Auth and contract | PASS | Fan signup/login, persisted session, admin role claims and guarded routes. |
| M2 Simulator | PARTIAL | Generates weighted deliveries and transactionally updates legal-ball score snapshots; sustained <=3s cadence/load has not been proven. |
| M3 Realtime | PARTIAL | WebSocket live delivery and ordered replay use Redis fanout and Mongo replay; 50-client and multi-instance load are not a production scale proof. |
| M4 Predictions | PASS | Validates over buckets, prevents duplicate/late picks, settles points and refreshes leaderboard data. |
| M5 Chat | PASS | Applies the per-user rate limit before moderation, uses local moderation on provider outage, and gates admin deletion. |
| M6 AI | PARTIAL | Ask answers from match data and refuses unsupported facts. Commentary can fall back when Groq/Gemini return quota/rate-limit errors (429). |
| M7 Match UI | PASS | Responsive match views, loading/error/not-found states, persistent theme and API URL configuration. |
| G1 Readiness | PARTIAL | `/api/health/ready` checks MongoDB and Redis; two-instance operation and scale are not proven. |
| G2 Innings summary | PASS | Displays the latest completed innings summary with three highlights and backfills completed innings. |
| Bonus | PARTIAL | PWA manifest, icons and offline scorecard cache are included. Voice Ask uses browser Web Speech support, which varies by browser/device. |

## Setup

Requirements: Node.js 20+, MongoDB configured as a replica set or mongos (transactions are used), and Redis 7+.

```sh
git clone https://github.com/beingzuhairkhan/krikbuzz_live.git
cd krikbuzz_live
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Fill the required MongoDB, Redis and JWT settings in `backend/.env`. Keep the files local; `.gitignore` excludes real `.env` files. Then run each app in a separate terminal:

```sh
cd backend
npm ci
npm run dev
```

```sh
cd frontend
npm ci
npm run dev
```

The frontend local server uses port 3100. Point `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` at the backend origin. On the hosted deployment, the frontend origin must be included in `CORS_ORIGINS` and `WS_ALLOWED_ORIGINS`.

## Environment reference

Examples and blank secret slots are in [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example). Never put real provider, database, Redis, JWT or admin passwords in source control.

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Runtime environment; also used by frontend tooling. |
| `PORT` | API listen port. |
| `PUBLIC_API_URL` | Public API origin metadata. |
| `MONGODB_URI` | MongoDB connection URI; required. |
| `MONGODB_DB` | Database name. |
| `MONGO_MAX_POOL` | Maximum Mongo connection pool. |
| `MONGO_SERVER_SELECTION_MS` | Mongo server selection timeout. |
| `REDIS_URL` | Redis connection URI; required. |
| `REDIS_MAX_POOL` | Redis connection pool limit. |
| `JWT_SECRET` | JWT signing secret; use a private random value of at least 32 characters. |
| `JWT_EXPIRES_IN` | JWT lifetime. |
| `JWT_ISSUER` | JWT issuer claim. |
| `JWT_AUDIENCE` | JWT audience claim. |
| `CORS_ORIGINS` | Comma-separated browser origins allowed by HTTP CORS. |
| `GROQ_API_KEY` | Optional Groq credential for commentary/AI. |
| `GROQ_MODEL` | Groq model name. |
| `GEMINI_API_KEY` | Optional Gemini credential for commentary/AI. |
| `GEMINI_MODEL` | Gemini model name. |
| `AI_TIMEOUT_MS` | Per-provider timeout. |
| `AI_TOTAL_DEADLINE_MS` | Total AI request deadline. |
| `AI_MAX_RETRIES` | Provider retry count. |
| `AI_CONCURRENCY` | AI queue worker concurrency. |
| `SIMULATOR_ENABLED` | Explicitly set `false` to disable the simulator. |
| `SIMULATOR_INTERVAL_MS` | Simulator tick interval. |
| `SIMULATOR_SEED` | Simulator outcome seed. |
| `SIMULATOR_LEASE_SECONDS` | Expiry for the per-match simulator lease. |
| `WORKER_MODE` | `auto`, `true` or `false` for API-owned queue workers. |
| `CHAT_RATE_LIMIT` | Chat attempts per rate window. |
| `CHAT_RATE_WINDOW_SECONDS` | Chat rate-limit window. |
| `WS_HEARTBEAT_MS` | WebSocket heartbeat interval. |
| `WS_MAX_BUFFERED_BYTES` | Maximum WebSocket payload/buffer size. |
| `WS_MAX_CONNECTIONS` | Per-process WebSocket connection limit. |
| `WS_REPLAY_BATCH` | WebSocket replay batch size. |
| `WS_ALLOWED_ORIGINS` | Comma-separated allowed WebSocket origins. |
| `LOG_LEVEL` | API log level. |
| `ASK_RATE_LIMIT` | Ask endpoint request limit. |
| `ASK_RATE_WINDOW_SECONDS` | Ask endpoint rate window. |
| `OUTBOX_POLL_MS` | Outbox polling interval. |
| `OUTBOX_BATCH` | Outbox batch size. |
| `ADMIN_BOOTSTRAP_EMAIL` | Email to upsert as the bootstrap admin. |
| `ADMIN_BOOTSTRAP_PASSWORD` | Private bootstrap admin password; never publish it. |
| `ADMIN_BOOTSTRAP_NAME` | Bootstrap admin display name. |
| `RENDER_GIT_COMMIT` | Optional Render commit metadata, normally platform-provided. |
| `GITHUB_SHA` | Optional GitHub build metadata, normally platform-provided. |
| `NEXT_PUBLIC_API_URL` | Frontend API origin. |
| `NEXT_PUBLIC_WS_URL` | Frontend WebSocket origin. |

## Endpoint and tool names

| Required name | Code name | Match |
|---|---|---|
| Health | `GET /api/health` | Match |
| Liveness/readiness | `GET /api/health/live`, `GET /api/health/ready` | Match |
| Metrics | `GET /api/metrics` | Match |
| Signup/login | `POST /api/auth/signup`, `POST /api/auth/login` | Match |
| Current user | `GET /api/users/me` (`POST /api/auth/me` also exists) | Match |
| Match list/snapshot | `GET /api/matches`, `GET /api/matches/:id` | Match |
| Ball replay | `GET /api/matches/:id/balls?since=:seq` | Match |
| Scorecard/commentary | `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/commentary`, `GET /api/matches/:id/commentary/:seq` | Match |
| Innings summary/leaderboard | `GET /api/matches/:id/innings-summary`, `GET /api/matches/:id/leaderboard` | Match |
| Prediction | `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions/me` | Match |
| Chat | `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat`, `DELETE /api/matches/:id/chat/:messageId` | Match |
| Grounded Ask | `POST /api/matches/:id/ask` | Match |
| Admin simulator/cycle | `POST /api/admin/simulator/start`, `POST /api/admin/simulator/stop`, `POST /api/admin/matches/:id/cycle` | Match |
| Admin single-delivery simulate | `POST /api/matches/:id/simulate` | Match |
| WebSocket | `/ws?matchId=:id&since=:seq` | Match |
| Named external MCP/function tools | None are exposed by this project | N/A |

## AI usage log

- Coding and documentation: OpenAI Codex assisted with repository changes, targeted checks and this submission documentation. Early light-theme palette overrides left some glows and borders too pale; those were replaced with light-only contrast rules. An initial admin bootstrap was only a manual script; it was changed to an idempotent startup upsert that safely skips when its three settings are absent.
- Commentary: Groq and Gemini are attempted through the provider router. Provider quota/rate-limit responses (including 429) can cause factual fallback commentary; fallback is labelled and this is why M6 is PARTIAL.
- Ask: the AI is given current match data and is expected to answer only grounded questions, refusing facts absent from the match snapshot/history.
- Moderation: AI moderation is attempted, with a local abuse-word check when the provider is unavailable. Chat rate limiting runs before moderation so provider latency cannot bypass the limit.
