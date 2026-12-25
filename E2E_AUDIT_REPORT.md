# Krikbuzz Live E2E Audit

**Audit date:** 2026-12-25
**Verdict:** Not ready for production deployment. Frontend and backend checks pass where the local environment permits, but the MongoDB replica-set, Redis, AI-provider, and dependency vulnerabilities remain release blockers.

## Scope and environment

- Audited the Next.js frontend and NestJS backend, using only project source, tests, configuration, and documentation. No `.env` or `.env.local` contents were read.
- Local MongoDB is 7.0.3 in standalone mode; transaction-backed workflows require a replica set. Docker is unavailable.
- Local Redis is 5.0.14.1; BullMQ requires Redis 6.2 or newer. The API logs a warning and continues to start.
- `GROQ_API_KEY` and `GEMINI_API_KEY` were absent from the process environment. Their values were never read or printed.
- Backend test helpers used a unique `krikbuzz_test_<pid>_<timestamp>` database and Redis DB 15. The earlier API smoke test used an audit database and Redis DB 14. Redis DB 0 was not touched.

## Changes made during the audit

| Area | Change | Evidence |
| --- | --- | --- |
| WebSocket replay | Reject a `since` cursor above MongoDB high-water with close code 1008 and `invalid-replay-cursor`. | `backend/src/realtime/realtime.service.ts`; regression case in `backend/test/e2e/api.e2e.spec.ts` |
| Chat identity | Resolve and publish the user's display name rather than their email; keep the optimistic frontend message consistent. | `backend/src/chat/chat.service.ts`; `backend/test/unit/chat.service.spec.ts`; `frontend/src/components/match/chat-panel.tsx` |
| Auth persistence | Persist auth in `sessionStorage`, validate restored tokens with `/users/me`, and clear expired sessions. | `frontend/src/stores/auth.store.ts`; `frontend/src/components/providers.tsx`; `frontend/src/lib/api/client.ts`; `frontend/tests/e2e/auth-session.spec.ts` |
| Form submission | Declare POST on auth, chat, and Ask forms to prevent native GET submissions before hydration. | `frontend/src/components/auth/auth-form.tsx`; `frontend/src/components/match/chat-panel.tsx`; `frontend/src/components/match/ask-panel.tsx` |
| Next.js route validation | Opt the live-match and scorecard routes out of instant-navigation validation through Server Component wrappers. The scorecard warning was reproduced, fixed, and checked again in the browser. | `frontend/src/app/match/[id]/page.tsx`; `frontend/src/app/match/[id]/scorecard/page.tsx` |
| UI copy | Correct the profile's outdated token-storage explanation. | `frontend/src/app/profile/page.tsx` |

## API and browser smoke results

| Flow | Result | Notes |
| --- | --- | --- |
| `GET /api/health` | Pass | Exact response: `{"status":"ok"}`. |
| `GET /api/health/ready` | Expected 503 | MongoDB is standalone, not a replica set. |
| Match, balls, scorecard, commentary, summary, leaderboard, Ask, metrics, Swagger | Pass in the earlier isolated API smoke run | Public/read routes responded. |
| Signup and login | Pass | Synthetic fan received `{token,user}`; duplicate signup returned 409. No real credentials were used. |
| Role escalation | Pass | Signup with a role was rejected with 400. |
| Auth guards | Pass | Unauthenticated profile returned 401; authenticated profile returned 200; fan simulate returned 403. |
| WebSocket `since=0` | Pass | Connection announced `ready:0`. |
| WebSocket future cursor | Pass after fix | `since=999` closes with policy code 1008 and `invalid-replay-cursor`. |
| Prediction | Blocked | Transaction cannot run against standalone MongoDB; API returned 503. |
| Chat post | Blocked/expected fail-closed | No AI moderation key; API returned 503 without storing/publishing a message. |
| Real AI response/moderation | Not verified | No Groq or Gemini key was available. |
| Live simulator and ball advancement | Not verified | Simulator was disabled during safe API smoke; standalone Mongo also blocks transactional writes. |
| 50-client WebSocket load test | Not run | Incompatible Redis and MongoDB prevent a valid load result. No latency or ordering claim is made. |

The browser signup/login smoke used a synthetic account. Auth survived a refresh, displayed the account name, and a later mocked 401 cleared the persisted session. Direct-match Playwright coverage passed. The profile copy and scorecard route wrapper were added after earlier tests and are covered by the final frontend checks below.

## Automated checks

| Project / command | Result |
| --- | --- |
| Backend `npm run build` | Pass (completed after the backend changes; no later backend source edits) |
| Backend `npm run typecheck` | Pass |
| Backend `npm run lint:check` | Pass |
| Backend `npm test` | 29/29 unit tests passed |
| Backend `npm run test:contract` | 2/2 passed |
| Backend `npm run test:integration` | 0/2 passed; both blocked by standalone MongoDB transaction support |
| Backend `npm run test:e2e` | 5/8 passed; the remaining failures were readiness 503 on standalone MongoDB and transaction-dependent simulation/chat |
| Backend `npm run format:check` | Fail: 81 existing files are not Prettier-formatted; no broad formatting was applied |
| Backend `npm run test:load` | Not run; incompatible services and disabled simulator |
| Frontend `npm run typecheck` | Pass |
| Frontend `npm run lint` | Pass |
| Frontend `npm test -- --maxWorkers=1` | 5/5 passed |
| Frontend `npm run test:e2e -- --workers=1` | 4/4 passed |
| Frontend `npm run build` | Pass |
| Frontend responsive overflow probe | No document-level overflow in the observed states at 360, 390, 768, 1280, or 1920 px across home, match, scorecard, and chat routes; see the database-isolation caveat below |

The first frontend tests were run concurrently with multiple workers and hit worker-start timeouts/timing failures; serial reruns passed. A production-browser probe later used a temporary process without an explicit `MONGODB_DB`, which selected the configured default database instead of the URI's database path. That database contained a legacy-shaped match record and no `demo` match; the home page raised a runtime error on the legacy record and match routes received 404/loading states. The probe performed reads only. A subsequent seed command inserted one demo record into that default database; it was identified by `_id` `6b2e3e340d88869cd2809119` and deleted immediately (`deletedCount: 1`). No existing document was overwritten, and no broad cleanup or index deletion was performed. Whether Mongoose created indexes during that seed process was not verified; indexes were not removed. A corrected isolated reseed attempt did not finish, so that later probe is not counted as a pass. Earlier successful live API/browser results came from the explicitly isolated audit setup.

## Dependency audit

- Frontend `npm audit`: **0 vulnerabilities**.
- Backend `npm audit`: **38 vulnerabilities** — 3 low, 19 moderate, 12 high, 4 critical.
- Backend production dependency tree: **19** — 7 moderate, 8 high, 4 critical. The other 19 are dev/build-time dependency-tree findings.
- `npm audit fix` (without `--force`) made no changes. Several direct-root fixes require breaking major upgrades in the NestJS/Mongoose toolchain; other transitive fixes were not applied by npm's no-force run. `--force` was not run.
- Notable runtime packages in the audit include `@nestjs/mongoose`, `mongoose`/`mongodb`, `@nestjs/platform-express`, `@nestjs/swagger`, `@nestjs/config`, `bullmq`, `body-parser`, `multer`, `lodash`, `js-yaml`, `qs`, and `cron-parser`. See the exact package/severity details from `npm audit` before deployment.

## Known gaps and release blockers

1. Provide MongoDB replica-set or Atlas replica-set connectivity, then rerun integration, transaction-dependent E2E, prediction, simulation, and settlement checks.
2. Upgrade Redis to 7+ (at minimum 6.2) and rerun BullMQ, replay, and 50-client load checks.
3. Configure `GROQ_API_KEY` and/or `GEMINI_API_KEY`; verify moderation, provider failover, and live AI behavior.
4. Review and resolve the backend production dependency vulnerabilities through a planned compatible upgrade; do not use `npm audit fix --force` blindly.
5. Admin UI and pause/resume/stop controls were not found. The backend exposes admin one-ball simulation only; do not assume those controls exist.
6. Full load/performance, deployment, and production credential checks remain unverified.

## Deployment checklist

- [ ] MongoDB replica-set URI and database name configured.
- [ ] Redis 7+ URL reachable from API and worker.
- [ ] Strong `JWT_SECRET` provided through a secret manager.
- [ ] `CORS_ORIGINS` and `WS_ALLOWED_ORIGINS` set to exact HTTPS/WSS frontend origins.
- [ ] Optional `GROQ_API_KEY` and/or `GEMINI_API_KEY` configured for AI features.
- [ ] Run `npm run build`, then `npm run start` for the API with `WORKER_MODE=false`.
- [ ] Run `npm run start:worker` separately with `WORKER_MODE=true`.
- [ ] Seed only the intended deployment database; verify `MONGODB_DB` explicitly as well as `MONGODB_URI`.
- [ ] Re-run integration/E2E/load tests against deployment-equivalent services and confirm `/api/health/ready`.
