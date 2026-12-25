import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue, Worker, JobsOptions } from "bullmq";
import Redis from "ioredis";
import { CommentaryService } from "../ai/commentary.service";
import { InningsSummaryService } from "../ai/innings-summary.service";
import { queueDepth } from "../observability/metrics";

export interface CommentaryJobData {
  matchId: string;
  seq: number;
}

export interface InningsSummaryJobData {
  matchId: string;
  cycle: number;
  innings: number;
}

@Injectable()
export class QueuesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueuesService.name);
  private commentaryQueue: Queue<CommentaryJobData> | null = null;
  private summaryQueue: Queue<InningsSummaryJobData> | null = null;
  private worker: Worker<CommentaryJobData> | null = null;
  private summaryWorker: Worker<InningsSummaryJobData> | null = null;
  private readonly connections: Redis[] = [];
  private metricsTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly commentary: CommentaryService,
    private readonly summaries: InningsSummaryService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const connection = this.createConnection();
    this.commentaryQueue = new Queue<CommentaryJobData>("commentary", {
      connection,
    });
    this.summaryQueue = new Queue<InningsSummaryJobData>("innings-summary", {
      connection: this.createConnection(),
    });

    const workerMode = this.config.get<string>("WORKER_MODE") ?? "auto";
    const enableWorker =
      workerMode === "true" ||
      (workerMode !== "false" && this.config.get("NODE_ENV") !== "test");

    if (enableWorker) {
      this.worker = new Worker<CommentaryJobData>(
        "commentary",
        async (job) => {
          await this.commentary.generateForDelivery(
            job.data.matchId,
            job.data.seq,
          );
        },
        {
          connection: this.createConnection(),
          concurrency: this.config.get<number>("AI_CONCURRENCY") as number,
          limiter: { max: 20, duration: 1000 },
        },
      );
      this.worker.on("failed", (_job, err) => {
        this.logger.warn(`Commentary job failed: ${err.name}`);
      });
      this.summaryWorker = new Worker<InningsSummaryJobData>(
        "innings-summary",
        async (job) => {
          await this.summaries.generate(
            job.data.matchId,
            job.data.cycle,
            job.data.innings,
          );
        },
        {
          connection: this.createConnection(),
          concurrency: 2,
        },
      );
      this.summaryWorker.on("failed", (_job, err) => {
        this.logger.warn(`Innings summary job failed: ${err.name}`);
      });
      this.logger.log("Commentary BullMQ worker started");
    }

    this.metricsTimer = setInterval(() => void this.refreshQueueDepth(), 5000);
    this.metricsTimer.unref();
    void this.refreshQueueDepth();
  }

  private createConnection(): Redis {
    const connection = new Redis(
      this.config.get<string>("REDIS_URL") as string,
      {
        maxRetriesPerRequest: null,
      },
    );
    this.connections.push(connection);
    return connection;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    await Promise.allSettled([
      this.worker?.close(),
      this.summaryWorker?.close(),
      this.commentaryQueue?.close(),
      this.summaryQueue?.close(),
    ]);
    await Promise.allSettled(
      this.connections.map((connection) => connection.quit()),
    );
  }

  async enqueueCommentary(matchId: string, seq: number): Promise<void> {
    if (!this.commentaryQueue) {
      throw new Error("Commentary queue is not initialized");
    }
    // Deterministic job ID to avoid duplicate commentary records on retries.
    const jobId = `commentary-${matchId}-${seq}`;
    await this.commentaryQueue.add("generate", { matchId, seq }, {
      jobId,
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 500,
      removeOnFail: 200,
    } as JobsOptions);
  }

  async enqueueInningsSummary(
    matchId: string,
    cycle: number,
    innings: number,
  ): Promise<void> {
    if (!this.summaryQueue) {
      throw new Error("Innings summary queue is not initialized");
    }
    await this.summaryQueue.add(
      "generate",
      { matchId, cycle, innings },
      {
        jobId: `innings-summary-${matchId}-${cycle}-${innings}`,
        attempts: 5,
        backoff: { type: "exponential", delay: 1000 },
        removeOnComplete: 500,
        removeOnFail: 200,
      },
    );
  }

  private async refreshQueueDepth(): Promise<void> {
    if (!this.commentaryQueue || !this.summaryQueue) return;
    try {
      const [commentary, summaries] = await Promise.all([
        this.commentaryQueue.getJobCounts("waiting"),
        this.summaryQueue.getJobCounts("waiting"),
      ]);
      queueDepth.set({ queue: "commentary" }, commentary.waiting ?? 0);
      queueDepth.set({ queue: "innings-summary" }, summaries.waiting ?? 0);
    } catch (error) {
      this.logger.warn(
        `Queue depth metrics failed: ${error instanceof Error ? error.name : "unknown error"}`,
      );
    }
  }
}
