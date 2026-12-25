import {
  Controller,
  Get,
  HttpStatus,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { InjectConnection } from "@nestjs/mongoose";
import { Connection } from "mongoose";
import { Inject } from "@nestjs/common";
import Redis from "ioredis";
import { REDIS_PRIMARY } from "../redis/redis.module";
import { simulatorRuntime } from "../observability/metrics";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Health check timed out")),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

@ApiTags("health")
@Controller("api/health")
export class HealthController {
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    @Inject(REDIS_PRIMARY) private readonly redis: Redis,
  ) {}

  @Get()
  status(): {
    status: string;
    buildSha: string;
    simulator: {
      running: boolean;
      lastBallAt: string | null;
      lastTickAt: string | null;
      lastTickError: string | null;
    };
  } {
    const iso = (value: number | null) =>
      value === null ? null : new Date(value).toISOString();
    return {
      status: "ok",
      buildSha:
        process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || "unknown",
      simulator: {
        running: simulatorRuntime.running,
        lastBallAt: iso(simulatorRuntime.lastBallAt),
        lastTickAt: iso(simulatorRuntime.lastTickAt),
        lastTickError: simulatorRuntime.lastTickError,
      },
    };
  }

  @Get("live")
  live(): { status: string } {
    return { status: "ok" };
  }

  @Get("ready")
  async ready(): Promise<{ status: string; mongo: string; redis: string }> {
    let mongoOk = false;
    if (this.mongo.readyState === 1 && this.mongo.db) {
      try {
        const hello = await withTimeout(
          this.mongo.db.admin().command({ hello: 1 }),
          500,
        );
        mongoOk = typeof hello.setName === "string" || hello.msg === "isdbgrid";
      } catch {
        mongoOk = false;
      }
    }
    let redisOk = false;
    try {
      const pong = await withTimeout(this.redis.ping(), 500);
      redisOk = pong === "PONG";
    } catch {
      redisOk = false;
    }
    if (!mongoOk || !redisOk) {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        status: "degraded",
        mongo: mongoOk ? "up" : "down",
        redis: redisOk ? "up" : "down",
      });
    }
    return { status: "ok", mongo: "up", redis: "up" };
  }
}
