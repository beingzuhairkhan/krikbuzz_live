# Krikbuzz Live frontend

Premium, mobile-first cricket match centre built with Next.js App Router, TypeScript and Tailwind CSS. Live data comes from the existing NestJS backend; the frontend does not run a simulator or maintain an independent copy of match state.

## Requirements

- Node.js 20.9 or newer and npm.
- The Krikbuzz backend running at `http://localhost:3000`.
- MongoDB replica set and Redis 7+ for backend features that require them.

## Run locally

1. Start the backend from `../backend` using its README setup.
2. Copy `.env.example` to `.env.local`.
3. Install and start this frontend:

```powershell
npm install
npm run dev
```

The frontend is served at `http://localhost:3100`. Set backend `CORS_ORIGINS` and `WS_ALLOWED_ORIGINS` to `http://localhost:3100` when the browser connects across origins. Use HTTPS/WSS origins in production.

## Commands

```powershell
npm run dev
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm start
```

Playwright tests intercept backend routes with fixtures. Those fixtures are test-only and are not enabled in the application. Browser binaries may need `npx playwright install chromium` on a new machine.

## Backend integration

The HTTP client uses the origins in `.env.local`; endpoint paths include `/api` exactly once. It follows the existing backend contract:

- Match list and snapshot: `GET /api/matches`, `GET /api/matches/:id`.
- All stored deliveries after a cursor: `GET /api/matches/:id/balls?since=<seq>`.
- Scorecard, commentary and innings summaries use their existing GET routes.
- Signup/login return `{ token, user }`; protected requests use `Authorization: Bearer`.
- Prediction and chat POSTs send `Idempotency-Key`; the client does not retry mutations automatically.
- Chat history is cursor-paginated; Ask is public and returns `{ answer }`.
- WS connects to `/ws?matchId=<id>&since=<lastContiguousSeq>`. Only contiguous ball sequence numbers advance the cursor. Gaps are recovered from the balls REST route; duplicate replay/live events are ignored.

The API returns player identifiers for active batters/bowlers and scorecard figures, not player display names. The UI shows those identifiers instead of inventing names. Targets, partnerships, maidens, and fall-of-wickets are omitted unless the API provides them. Auth tokens are held in `sessionStorage` so a page refresh in the same tab can restore the session; they are not written to `localStorage`. Because browser storage is accessible to JavaScript, production deployments still need strong XSS protections. Restored tokens are checked with the backend, and expired sessions are cleared.

The frontend needs the API available to render fixtures. When it is offline, the interface shows a retryable error instead of demo scores or generated balls. Live AI answers, moderated chat, predictions and leaderboard settlement depend on the backend, MongoDB, Redis and configured provider credentials.
