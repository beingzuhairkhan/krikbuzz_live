# Architecture

## Runtime flow

```mermaid
flowchart LR
  Browser[Next.js frontend on Vercel]
  API[NestJS HTTP API on Render]
  WS[Native WebSocket hub]
  Mongo[(MongoDB replica set)]
  Redis[(Redis)]
  Queue[BullMQ queues and workers]
  Sim[Simulator service]
  AI[Groq / Gemini]

  Browser -->|REST: auth, score, chat, predictions, Ask| API
  Browser <-->|/ws?matchId=...&since=...| WS
  API --> Mongo
  API --> Redis
  API --> Sim
  Sim -->|transaction: delivery + score + outbox| Mongo
  Sim --> Queue
  Mongo -->|pending outbox| Queue
  Queue -->|publish live events| Redis
  Redis --> WS
  Queue -->|async commentary and summaries| AI
  AI -->|labelled result or fallback| Mongo
  Queue --> Mongo
```

The simulator writes the delivery, score snapshot and outbox records in a Mongo transaction. Outbox publishing fans events through Redis; WebSocket clients get ordered live balls and can replay missed balls from Mongo using `since`. Commentary and summary work is queued after the ball commit so provider latency does not delay the score broadcast. Ask reads match data and returns grounded answers/refusals.

## Data model

MongoDB collections below use string IDs for application relationships; there are no database foreign-key constraints.

| Collection | Main fields | Relations and purpose |
|---|---|---|
| `users` | `name`, unique `email`, `passwordHash`, `role`, `points` | Authenticated fan/admin identity. Referenced by predictions, chat and leaderboard rows. |
| `matches` | `publicId`, teams/rosters, `status`, `cycle`, `innings`, `runs`, `wickets`, `legalBalls`, `lastSeq`, `version` | Parent match snapshot; `publicId` is used by every match-scoped collection. |
| `deliveries` | `matchId`, `seq`, `cycle`, `innings`, `over`, `ballInOver`, batter/bowler IDs, runs/extras/wicket, score snapshot | Immutable ball history and WebSocket replay source. Sequence is unique per match. |
| `overstates` | `matchId`, `cycle`, `innings`, `over`, `status`, `totalRuns`, `settledAt` | Over lock and final actual total used to settle predictions. |
| `predictions` | match/cycle/innings/over, `userId`, `bucket`, `points`, `settledAt` | One prediction per fan and over; bucket is `0-5`, `6-10` or `11+`. |
| `leaderboard` | `matchId`, `userId`, `points`, `correctBuckets`, user display data | Aggregated per-match ranking from settled predictions. |
| `chats` | `matchId`, `userId`, `userName`, `text`, moderation result, idempotency key | Accepted moderated chat history; admin delete emits a realtime outbox event. |
| `commentary` | `matchId`, `seq`, `cycle`, `text`, `source` | One generated or fallback line associated with a ball. |
| `innings summaries` | `matchId`, `cycle`, `innings`, `highlights`, `source` | Completed innings summary and three highlight records. |
| `outboxevents` | unique `eventId`, `matchId`, `type`, `seq`, `payload`, `status`, `publishedAt` | Transactional handoff to Redis and queued work. |
| `simulatorleases` | unique `matchId`, `owner`, `expiresAt`, fencing counter | Prevents two simulator processes from committing the same match tick. |
| `idempotency` | `key`, `operation`, `userId`, payload hash, saved result, expiry | Safe retries for writes such as chat and predictions. |

## Trade-offs

1. **Mongo transactions for score correctness.** Score, ball and outbox commit together, which avoids a score without a replay event. This requires a replica set or mongos and adds database round trips.
2. **Expiring simulator lease with fencing.** Each match has one short-lived owner; expiry lets another process recover after a crash. It protects against duplicate writes but does not guarantee a fixed tick interval during slow Mongo transactions.
3. **Outbox plus Redis Pub/Sub.** The outbox makes committed events retryable and Redis spreads them to connected API instances. Pub/Sub itself is not durable; reconnect replay comes from Mongo, so a reconnect can cost a database read.
4. **AI off the ball hot path.** Commentary runs asynchronously and has a factual fallback. This keeps scoring responsive when providers time out, but rate limits/quota can mean users see fallback rather than generated commentary.
5. **Prediction lock before settlement.** An over state closes the prediction window and stores actual runs before awarding 10/3/0 points. This avoids late/duplicate scoring but relies on transaction availability.
6. **Rate limit before moderation.** Chat limits every attempt before calling AI, and local word checks preserve moderation during provider outages. This bounds spend/latency; the local list is simpler than full contextual moderation.

## Scale and readiness

`GET /api/health/ready` checks MongoDB and Redis reachability. The current production response reported both as up, but this does not prove redundant instances. The lease and Redis fanout are designed for multiple API processes; no two-instance failover/load test has been completed.

100,000 concurrent WebSocket clients are not verified. `WS_MAX_CONNECTIONS` is per process, and the default is far below 100,000. A deployment at that scale would need measured connection capacity, multiple WS/API instances, load-balancer WebSocket support, Redis capacity and replay/DB load tests. Neither the API, MongoDB nor Redis sizing for 100k clients is claimed here.
