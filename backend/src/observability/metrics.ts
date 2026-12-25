import { Registry, Histogram, Counter, Gauge } from "prom-client";

export const registry = new Registry();

export const simulatorRuntime = {
  running: false,
  lastBallAt: null as number | null,
  lastTickAt: null as number | null,
  lastTickError: null as string | null,
};

export const wsConnections = new Gauge({
  name: "krikbuzz_ws_connections",
  help: "Active WebSocket connections",
  registers: [registry],
});

export const ballBroadcastLatency = new Histogram({
  name: "krikbuzz_ball_broadcast_latency_seconds",
  help: "Latency from ball commit to WS broadcast",
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [registry],
});

export const replayLag = new Histogram({
  name: "krikbuzz_replay_lag_balls",
  help: "Number of balls replayed per reconnect",
  buckets: [1, 5, 10, 50, 100, 500, 1000],
  registers: [registry],
});

export const simulatorHeartbeat = new Gauge({
  name: "krikbuzz_simulator_heartbeat_timestamp",
  help: "Unix seconds of last simulator tick on this process",
  registers: [registry],
});

export const outboxBacklog = new Gauge({
  name: "krikbuzz_outbox_backlog",
  help: "Pending outbox events",
  registers: [registry],
});

export const aiLatency = new Histogram({
  name: "krikbuzz_ai_latency_seconds",
  help: "AI provider latency",
  labelNames: ["provider"] as const,
  buckets: [0.1, 0.25, 0.5, 1, 2, 4, 8],
  registers: [registry],
});

export const aiFallbackTotal = new Counter({
  name: "krikbuzz_ai_fallback_total",
  help: "AI provider fallbacks",
  labelNames: ["from", "to"] as const,
  registers: [registry],
});

export const aiProviderErrors = new Counter({
  name: "krikbuzz_ai_provider_errors_total",
  help: "AI provider errors by provider and safe error category",
  labelNames: ["provider", "code"] as const,
  registers: [registry],
});

export const moderationRejections = new Counter({
  name: "krikbuzz_moderation_rejections_total",
  help: "Chat messages rejected by moderation",
  registers: [registry],
});

export const httpErrors = new Counter({
  name: "krikbuzz_http_errors_total",
  help: "HTTP errors",
  labelNames: ["status"] as const,
  registers: [registry],
});

export const queueDepth = new Gauge({
  name: "krikbuzz_queue_depth",
  help: "BullMQ queue depth",
  labelNames: ["queue"] as const,
  registers: [registry],
});
