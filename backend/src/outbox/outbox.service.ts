import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConfigService } from "@nestjs/config";
import { Model } from "mongoose";
import Redis from "ioredis";
import { OutboxEvent, OutboxEventDocument } from "../database/schemas";
import { REDIS_PRIMARY } from "../redis/redis.module";
import { outboxBacklog } from "../observability/metrics";
import { QueuesService } from "../queues/queues.service";

@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxService.name);
  private timer: NodeJS.Timeout | null = null;
  private activePublish: Promise<void> | null = null;

  constructor(
    @InjectModel(OutboxEvent.name)
    private readonly outboxModel: Model<OutboxEventDocument>,
    @Inject(REDIS_PRIMARY) private readonly redis: Redis,
    private readonly config: ConfigService,
    private readonly queues: QueuesService,
  ) {}

  onModuleInit(): void {
    const poll = this.config.get<number>("OUTBOX_POLL_MS") as number;
    this.timer = setInterval(() => void this.publishPending(), poll);
    this.timer.unref();
    // Also run immediately so a committed event isn't stuck until the first tick.
    void this.publishPending();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.activePublish;
  }

  async publishPending(): Promise<void> {
    if (this.activePublish) return this.activePublish;
    const active = this.publishPendingBatch();
    this.activePublish = active;
    try {
      await active;
    } finally {
      if (this.activePublish === active) this.activePublish = null;
    }
  }

  private async publishPendingBatch(): Promise<void> {
    try {
      const batch = this.config.get<number>("OUTBOX_BATCH") as number;
      const events = await this.outboxModel
        .find({ status: "pending" })
        .sort({ createdAt: 1, seq: 1 })
        .limit(batch)
        .exec();
      outboxBacklog.set(
        await this.outboxModel.countDocuments({ status: "pending" }).exec(),
      );
      for (const ev of events) {
        try {
          const channel = `krikbuzz:match:${ev.matchId}`;
          const commitTs = ev.payload.commitTs;
          if (
            ev.type === "ball" &&
            (typeof commitTs !== "number" || !Number.isFinite(commitTs))
          ) {
            throw new Error(`Ball event ${ev.eventId} is missing commitTs`);
          }
          const payload = JSON.stringify(
            ev.type === "ball"
              ? { ...(ev.payload as Record<string, unknown>), broadcastAt: Date.now() }
              : ev.payload,
          );
          if (ev.type === "ball") {
            await this.redis.set(`ball:${ev.matchId}:seq:${ev.seq}`, payload);
            await this.redis.eval(
              "local v=redis.call('GET',KEYS[1]); if (not v) or tonumber(ARGV[1])>tonumber(v) then return redis.call('SET',KEYS[1],ARGV[1]); end; return v",
              1,
              `match:highwater:${ev.matchId}`,
              String(ev.seq),
            );
            await this.redis.publish(channel, payload);
          } else if (ev.type === "innings_summary_requested") {
            const summary = ev.payload as {
              cycle: number;
              innings: number;
            };
            await this.queues.enqueueInningsSummary(
              ev.matchId,
              summary.cycle,
              summary.innings,
            );
          } else {
            await this.redis.publish(channel, payload);
          }
          ev.status = "published";
          ev.publishedAt = new Date();
          await ev.save();
          if (ev.type === "ball") {
            const data = ev.payload as { matchId: string; seq: number };
            void this.queues
              .enqueueCommentary(data.matchId, data.seq)
              .catch((error: unknown) => {
                this.logger.warn(
                  `Commentary enqueue failed: ${error instanceof Error ? error.name : "unknown error"}`,
                );
              });
          }
        } catch (err) {
          this.logger.warn(
            `Outbox publish failed for event type ${ev.type}: ${err instanceof Error ? err.name : "unknown error"}`,
          );
          // Leave status pending for retry.
          break;
        }
      }
    } catch (error) {
      this.logger.error(
        `Outbox polling failed: ${error instanceof Error ? error.name : "unknown error"}`,
      );
    }
  }
}
