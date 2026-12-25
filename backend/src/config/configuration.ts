import { Env } from "./env.validation";

export const appConfig = (): Env => {
  const workerMode = process.env.WORKER_MODE;
  return {
    NODE_ENV: (process.env.NODE_ENV as Env["NODE_ENV"]) || "development",
    PORT: parseInt(process.env.PORT || "3000", 10),
    PUBLIC_API_URL: process.env.PUBLIC_API_URL || "",
    MONGODB_URI: process.env.MONGODB_URI || "",
    MONGODB_DB: process.env.MONGODB_DB || "krikbuzz",
    MONGO_MAX_POOL: parseInt(process.env.MONGO_MAX_POOL || "20", 10),
    MONGO_SERVER_SELECTION_MS: parseInt(
      process.env.MONGO_SERVER_SELECTION_MS || "8000",
      10,
    ),
    REDIS_URL: process.env.REDIS_URL || "",
    REDIS_MAX_POOL: parseInt(process.env.REDIS_MAX_POOL || "30", 10),
    JWT_SECRET: process.env.JWT_SECRET || "",
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "1h",
    JWT_ISSUER: process.env.JWT_ISSUER || "krikbuzz",
    JWT_AUDIENCE: process.env.JWT_AUDIENCE || "krikbuzz-api",
    CORS_ORIGINS: process.env.CORS_ORIGINS || "",
    GROQ_API_KEY: process.env.GROQ_API_KEY || "",
    GROQ_MODEL: process.env.GROQ_MODEL || "llama-3.1-8b-instant",
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
    GEMINI_MODEL: process.env.GEMINI_MODEL || "gemini-2.5-flash-lite",
    AI_TIMEOUT_MS: parseInt(process.env.AI_TIMEOUT_MS || "4000", 10),
    AI_TOTAL_DEADLINE_MS: parseInt(
      process.env.AI_TOTAL_DEADLINE_MS || "9000",
      10,
    ),
    AI_MAX_RETRIES: parseInt(process.env.AI_MAX_RETRIES || "1", 10),
    AI_CONCURRENCY: parseInt(process.env.AI_CONCURRENCY || "4", 10),
    SIMULATOR_ENABLED: process.env.SIMULATOR_ENABLED !== "false",
    SIMULATOR_INTERVAL_MS: parseInt(
      process.env.SIMULATOR_INTERVAL_MS || "1000",
      10,
    ),
    SIMULATOR_SEED: parseInt(process.env.SIMULATOR_SEED || "1", 10),
    SIMULATOR_LEASE_SECONDS: parseInt(
      process.env.SIMULATOR_LEASE_SECONDS || "15",
      10,
    ),
    WORKER_MODE:
      workerMode === "true" || workerMode === "false" ? workerMode : "auto",
    CHAT_RATE_LIMIT: parseInt(process.env.CHAT_RATE_LIMIT || "5", 10),
    CHAT_RATE_WINDOW_SECONDS: parseInt(
      process.env.CHAT_RATE_WINDOW_SECONDS || "10",
      10,
    ),
    WS_HEARTBEAT_MS: parseInt(process.env.WS_HEARTBEAT_MS || "30000", 10),
    WS_MAX_BUFFERED_BYTES: parseInt(
      process.env.WS_MAX_BUFFERED_BYTES || "1048576",
      10,
    ),
    WS_MAX_CONNECTIONS: parseInt(process.env.WS_MAX_CONNECTIONS || "5000", 10),
    WS_REPLAY_BATCH: parseInt(process.env.WS_REPLAY_BATCH || "200", 10),
    WS_ALLOWED_ORIGINS: process.env.WS_ALLOWED_ORIGINS || "",
    LOG_LEVEL: process.env.LOG_LEVEL || "info",
    ASK_RATE_LIMIT: parseInt(process.env.ASK_RATE_LIMIT || "10", 10),
    ASK_RATE_WINDOW_SECONDS: parseInt(
      process.env.ASK_RATE_WINDOW_SECONDS || "60",
      10,
    ),
    OUTBOX_POLL_MS: parseInt(process.env.OUTBOX_POLL_MS || "500", 10),
    OUTBOX_BATCH: parseInt(process.env.OUTBOX_BATCH || "100", 10),
    ADMIN_BOOTSTRAP_EMAIL: process.env.ADMIN_BOOTSTRAP_EMAIL || "",
    ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD || "",
    ADMIN_BOOTSTRAP_NAME: process.env.ADMIN_BOOTSTRAP_NAME || "",
  };
};
