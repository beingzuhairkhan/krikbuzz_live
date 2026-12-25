import Joi from "joi";

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid("development", "test", "production")
    .default("development"),
  PORT: Joi.number().default(3000),
  PUBLIC_API_URL: Joi.string()
    .uri({ allowRelative: false })
    .allow("")
    .default(""),

  MONGODB_URI: Joi.string().required().messages({
    "any.required":
      "MONGODB_URI is required (e.g. MongoDB Atlas SRV or replica set URI).",
  }),
  MONGODB_DB: Joi.string().default("krikbuzz"),
  MONGO_MAX_POOL: Joi.number().default(20),
  MONGO_SERVER_SELECTION_MS: Joi.number().default(8000),

  REDIS_URL: Joi.string().required().messages({
    "any.required": "REDIS_URL is required (for example, redis://host:6379).",
  }),
  REDIS_MAX_POOL: Joi.number().default(30),

  JWT_SECRET: Joi.string().min(32).required().messages({
    "any.required": "JWT_SECRET is required",
    "string.min": "JWT_SECRET must be at least 32 characters",
  }),
  JWT_EXPIRES_IN: Joi.string().default("1h"),
  JWT_ISSUER: Joi.string().default("krikbuzz"),
  JWT_AUDIENCE: Joi.string().default("krikbuzz-api"),

  CORS_ORIGINS: Joi.string().allow("").default(""),

  GROQ_API_KEY: Joi.string().allow("").default(""),
  GROQ_MODEL: Joi.string().default("llama-3.1-8b-instant"),
  GEMINI_API_KEY: Joi.string().allow("").default(""),
  GEMINI_MODEL: Joi.string().default("gemini-3.5-flash-lite"),

  AI_TIMEOUT_MS: Joi.number().default(4000),
  AI_TOTAL_DEADLINE_MS: Joi.number().default(9000),
  AI_MAX_RETRIES: Joi.number().default(1),
  AI_CONCURRENCY: Joi.number().default(4),

  SIMULATOR_ENABLED: Joi.boolean().default(true),
  SIMULATOR_INTERVAL_MS: Joi.number()
    .integer()
    .min(250)
    .max(3000)
    .default(2000),
  SIMULATOR_SEED: Joi.number().integer().default(1),
  SIMULATOR_LEASE_SECONDS: Joi.number().default(15),
  WORKER_MODE: Joi.string().valid("auto", "true", "false").default("auto"),

  CHAT_RATE_LIMIT: Joi.number().default(5),
  CHAT_RATE_WINDOW_SECONDS: Joi.number().default(10),

  WS_HEARTBEAT_MS: Joi.number().default(30000),
  WS_MAX_BUFFERED_BYTES: Joi.number().default(1048576),
  WS_MAX_CONNECTIONS: Joi.number().default(5000),
  WS_REPLAY_BATCH: Joi.number().default(200),
  WS_ALLOWED_ORIGINS: Joi.string().allow("").default(""),

  LOG_LEVEL: Joi.string()
    .valid("fatal", "error", "warn", "info", "debug", "trace")
    .default("info"),

  ASK_RATE_LIMIT: Joi.number().default(10),
  ASK_RATE_WINDOW_SECONDS: Joi.number().default(60),

  OUTBOX_POLL_MS: Joi.number().default(500),
  OUTBOX_BATCH: Joi.number().default(100),

  ADMIN_BOOTSTRAP_EMAIL: Joi.string().allow("").default(""),
  ADMIN_BOOTSTRAP_PASSWORD: Joi.string().allow("").default(""),
  ADMIN_BOOTSTRAP_NAME: Joi.string().allow("").default(""),
});

export type Env = {
  NODE_ENV: "development" | "test" | "production";
  PORT: number;
  PUBLIC_API_URL: string;
  MONGODB_URI: string;
  MONGODB_DB: string;
  MONGO_MAX_POOL: number;
  MONGO_SERVER_SELECTION_MS: number;
  REDIS_URL: string;
  REDIS_MAX_POOL: number;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  CORS_ORIGINS: string;
  GROQ_API_KEY: string;
  GROQ_MODEL: string;
  GEMINI_API_KEY: string;
  GEMINI_MODEL: string;
  AI_TIMEOUT_MS: number;
  AI_TOTAL_DEADLINE_MS: number;
  AI_MAX_RETRIES: number;
  AI_CONCURRENCY: number;
  SIMULATOR_ENABLED: boolean;
  SIMULATOR_INTERVAL_MS: number;
  SIMULATOR_SEED: number;
  SIMULATOR_LEASE_SECONDS: number;
  WORKER_MODE: "auto" | "true" | "false";
  CHAT_RATE_LIMIT: number;
  CHAT_RATE_WINDOW_SECONDS: number;
  WS_HEARTBEAT_MS: number;
  WS_MAX_BUFFERED_BYTES: number;
  WS_MAX_CONNECTIONS: number;
  WS_REPLAY_BATCH: number;
  WS_ALLOWED_ORIGINS: string;
  LOG_LEVEL: string;
  ASK_RATE_LIMIT: number;
  ASK_RATE_WINDOW_SECONDS: number;
  OUTBOX_POLL_MS: number;
  OUTBOX_BATCH: number;
  ADMIN_BOOTSTRAP_EMAIL: string;
  ADMIN_BOOTSTRAP_PASSWORD: string;
  ADMIN_BOOTSTRAP_NAME: string;
};
