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
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import Redis from "ioredis";
import { REDIS_PRIMARY } from "../redis/redis.module";
import { simulatorRuntime } from "../observability/metrics";
import { Delivery, DeliveryDocument } from "../database/schemas";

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
    @InjectModel(Delivery.name)
    private readonly deliveries: Model<DeliveryDocument>,
  ) {}

  @Get()
  async status(): Promise<{
    status: string;
    buildSha: string;
    simulator: {
      running: boolean;
      lastBallAt: string | null;
      lastTickAt: string | null;
      lastTickError: string | null;
    };
  }> {
    let lastBallAt = simulatorRuntime.lastBallAt;
    try {
      const last = await this.deliveries
        .findOne({ matchId: "demo" })
        .sort({ seq: -1 })
        .select({ commitTs: 1 })
        .lean()
        .exec();
      if (typeof last?.commitTs === "number") lastBallAt = last.commitTs;
    } catch {
      // Keep the process-local timestamp if Mongo is unavailable; readiness reports the outage.
    }
    const activelyAdvancing =
      lastBallAt !== null && Date.now() - lastBallAt < 10_000;
    const iso = (value: number | null) =>
      value === null ? null : new Date(value).toISOString();
    return {
      status: "ok",
      buildSha:
        process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || "unknown",
      simulator: {
        running: simulatorRuntime.running && activelyAdvancing,
        lastBallAt: iso(lastBallAt),
        lastTickAt: activelyAdvancing
          ? iso(lastBallAt)
          : iso(simulatorRuntime.lastTickAt),
        lastTickError: activelyAdvancing
          ? null
          : simulatorRuntime.lastTickError,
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
