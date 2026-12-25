import { Inject, Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { WebSocketServer, WebSocket } from "ws";
import { IncomingMessage } from "http";
import type { Server as HttpServer } from "http";
import Redis from "ioredis";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { ConfigService } from "@nestjs/config";
import { REDIS_PRIMARY, REDIS_SUBSCRIBER } from "../redis/redis.module";
import {
  Delivery,
  DeliveryDocument,
  Match,
  MatchDocument,
} from "../database/schemas";
import {
  wsConnections,
  ballBroadcastLatency,
  replayLag,
} from "../observability/metrics";

interface SocketMeta {
  matchId: string | null;
  lastDeliveredSeq: number;
  mode: "replay" | "live";
  buffer: Map<number, string>;
  reconciling: boolean;
  isAlive: boolean;
  subscribedChannel: string | null;
}

interface BallPayload {
  type: string;
  matchId: string;
  seq: number;
  ball?: Record<string, unknown>;
  score?: Record<string, unknown>;
  commitTs?: number;
}

function commitTimestamp(document: object): number | undefined {
  const commitTs = (document as { commitTs?: unknown }).commitTs;
  return typeof commitTs === "number" && Number.isFinite(commitTs)
    ? commitTs
    : undefined;
}

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private wss: WebSocketServer | null = null;
  private readonly sockets = new Map<WebSocket, SocketMeta>();
  private heartbeat: NodeJS.Timeout | null = null;
  private reconciler: NodeJS.Timeout | null = null;
  private channelHandler: ((channel: string, message: string) => void) | null =
    null;
  private subscribedChannels = new Set<string>();

  constructor(
    @Inject(REDIS_PRIMARY) private readonly redis: Redis,
    @Inject(REDIS_SUBSCRIBER) private readonly redisSub: Redis,
    private readonly config: ConfigService,
    @InjectModel(Match.name) private readonly matches: Model<MatchDocument>,
    @InjectModel(Delivery.name)
    private readonly deliveries: Model<DeliveryDocument>,
  ) {}

  attach(httpServer: HttpServer): void {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: "/ws",
      maxPayload: this.config.get<number>("WS_MAX_BUFFERED_BYTES") as number,
    });

    this.wss.on("connection", (socket: WebSocket, req: IncomingMessage) => {
      void this.onConnection(socket, req);
    });

    const hb = this.config.get<number>("WS_HEARTBEAT_MS") as number;
    this.heartbeat = setInterval(() => this.sweepDeadSockets(), hb);
    this.heartbeat.unref();

    // Periodically reconcile the high-water mark so a client sitting idle
    // still catches up on a final missed event.
    this.reconciler = setInterval(() => void this.reconcileAll(), hb * 2);
    this.reconciler.unref();

    // Set up the Redis subscription handler once.
    this.channelHandler = (channel: string, message: string) => {
      this.broadcastFromRedis(channel, message);
    };
    this.redisSub.on("message", this.channelHandler);
    this.redisSub.on("reconnect", () => {
      this.logger.warn("Redis subscriber reconnecting; resubscribing");
      void this.resubscribe();
    });
  }

  onModuleDestroy(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.reconciler) clearInterval(this.reconciler);
    if (this.channelHandler) {
      this.redisSub.off("message", this.channelHandler);
    }
    for (const socket of this.sockets.keys()) {
      socket.close(1001, "server-shutdown");
    }
    this.wss?.close();
  }

  private async resubscribe(): Promise<void> {
    for (const ch of this.subscribedChannels) {
      try {
        await this.redisSub.subscribe(ch);
      } catch (err) {
        this.logger.warn(
          `Redis resubscribe failed: ${err instanceof Error ? err.name : "unknown error"}`,
        );
      }
    }
  }

  private async onConnection(
    socket: WebSocket,
    req: IncomingMessage,
  ): Promise<void> {
    if (
      this.sockets.size >=
      (this.config.get<number>("WS_MAX_CONNECTIONS") as number)
    ) {
      socket.close(1013, "connection-limit-reached");
      return;
    }

    if (!this.originAllowed(req)) {
      socket.close(1008, "origin-not-allowed");
      return;
    }

    const url = new URL(req.url ?? "/ws", "http://localhost");
    const matchId = url.searchParams.get("matchId");
    const sinceRaw = url.searchParams.get("since") ?? "0";
    const since = /^\d+$/.test(sinceRaw) ? parseInt(sinceRaw, 10) : NaN;

    if (!matchId || Number.isNaN(since) || since < 0) {
      socket.close(1008, "invalid-matchId-or-since");
      return;
    }

    const meta: SocketMeta = {
      matchId,
      lastDeliveredSeq: since,
      mode: "replay",
      buffer: new Map(),
      reconciling: false,
      isAlive: true,
      subscribedChannel: `krikbuzz:match:${matchId}`,
    };
    this.sockets.set(socket, meta);
    wsConnections.set(this.sockets.size);

    socket.on("pong", () => {
      meta.isAlive = true;
    });
    socket.on("close", () => {
      this.sockets.delete(socket);
      wsConnections.set(this.sockets.size);
    });
    socket.on("error", () => {
      this.sockets.delete(socket);
      wsConnections.set(this.sockets.size);
    });
    socket.on("message", (data: Buffer, isBinary: boolean) => {
      if (isBinary) {
        socket.close(1003, "binary-not-supported");
        return;
      }
      // We only support client pings for keepalive.
      const text = data.toString("utf8").slice(0, 128);
      if (text === "ping") socket.send(JSON.stringify({ type: "pong" }));
      else socket.close(1008, "unsupported-message");
    });

    // Start the race-free handoff sequence.
    await this.doReplayHandoff(socket, meta, matchId, since);
  }

  private originAllowed(req: IncomingMessage): boolean {
    const allowed = (this.config.get<string>("WS_ALLOWED_ORIGINS") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (allowed.length === 0) return true; // open by default (non-browser clients)
    const origin = req.headers.origin;
    if (!origin) return true; // non-browser
    return allowed.includes(origin);
  }

  private async doReplayHandoff(
    socket: WebSocket,
    meta: SocketMeta,
    matchId: string,
    since: number,
  ): Promise<void> {
    const channel = `krikbuzz:match:${matchId}`;
    try {
      // 1-3. Subscribe to live events FIRST and buffer anything incoming.
      if (!this.subscribedChannels.has(channel)) {
        await this.redisSub.subscribe(channel);
        this.subscribedChannels.add(channel);
      }

      // 4-5. Read the committed high-water mark from Mongo.
      const highWater = await this.readHighWater(matchId);
      if (since > highWater) {
        socket.close(1008, "invalid-replay-cursor");
        return;
      }

      // 6. Replay all balls (since, highWater].
      await this.replayRange(socket, meta, matchId, since, highWater);

      // 7-9. Drain buffered events, skipping already-delivered seqs.
      while (meta.buffer.size > 0) {
        const [seq, payload] = [...meta.buffer.entries()].sort(
          (a, b) => a[0] - b[0],
        )[0];
        if (seq <= meta.lastDeliveredSeq) {
          meta.buffer.delete(seq);
          continue;
        }
        if (seq > meta.lastDeliveredSeq + 1) {
          await this.fillGap(
            socket,
            meta,
            matchId,
            meta.lastDeliveredSeq + 1,
            seq - 1,
          );
        }
        if (socket.readyState !== WebSocket.OPEN) return;
        socket.send(payload);
        meta.lastDeliveredSeq = seq;
        meta.buffer.delete(seq);
        this.observeBroadcastLatency(
          (JSON.parse(payload) as BallPayload).commitTs,
        );
      }

      // 10. Switch to live mode.
      meta.mode = "live";
      replayLag.observe(Math.max(0, meta.lastDeliveredSeq - since));
      socket.send(
        JSON.stringify({
          type: "ready",
          matchId,
          lastDeliveredSeq: meta.lastDeliveredSeq,
        }),
      );
    } catch (err) {
      this.logger.warn(
        `Replay handoff failed: ${err instanceof Error ? err.name : "unknown error"}`,
      );
      socket.close(1011, "replay-failed");
    }
  }

  private async readHighWater(matchId: string): Promise<number> {
    const match = await this.matches
      .findOne({ publicId: matchId })
      .select({ lastSeq: 1 })
      .lean()
      .exec();
    if (!match) throw new Error(`Match ${matchId} not found`);
    return match.lastSeq;
  }

  private async replayRange(
    socket: WebSocket,
    meta: SocketMeta,
    matchId: string,
    from: number,
    to: number,
  ): Promise<void> {
    if (from >= to || socket.readyState !== WebSocket.OPEN) return;
    const batchSize = this.config.get<number>("WS_REPLAY_BATCH") as number;
    let cursor = from;
    while (cursor < to) {
      const upper = Math.min(cursor + batchSize, to);
      const seqs = Array.from(
        { length: upper - cursor },
        (_, index) => cursor + index + 1,
      );
      const cached = await this.redis.mget(
        ...seqs.map((seq) => `ball:${matchId}:seq:${seq}`),
      );
      const missing = seqs.filter((_, index) => cached[index] === null);
      const rows = missing.length
        ? await this.deliveries
            .find({ matchId, seq: { $in: missing } })
            .sort({ seq: 1 })
            .lean()
            .exec()
        : [];
      const bySeq = new Map(rows.map((ball) => [ball.seq, ball]));
      let expectedSeq = cursor + 1;
      for (let index = 0; index < seqs.length; index += 1) {
        const seq = seqs[index];
        const cachePayload = cached[index];
        const stored = bySeq.get(seq);
        const cachedBall = cachePayload
          ? (JSON.parse(cachePayload) as BallPayload)
          : null;
        if (!stored && !cachedBall)
          throw new Error(`Replay sequence gap at ${seq}`);
        const ballSeq = stored?.seq ?? cachedBall?.seq;
        if (ballSeq !== seq)
          throw new Error(`Replay sequence mismatch at ${seq}`);
        if (seq <= meta.lastDeliveredSeq) continue;
        if (seq !== expectedSeq || seq !== meta.lastDeliveredSeq + 1) {
          throw new Error(`Replay sequence gap at ${expectedSeq}`);
        }
        const payload =
          cachePayload ??
          JSON.stringify({
            type: "ball",
            matchId,
            seq,
            cycle: stored?.cycle,
            innings: stored?.innings,
            commitTs: stored ? commitTimestamp(stored) : cachedBall?.commitTs,
            ball: {
              seq,
              over: stored?.over,
              ballInOver: stored?.ballInOver,
              batterId: stored?.batterId,
              bowlerId: stored?.bowlerId,
              runsOffBat: stored?.runsOffBat,
              extras: stored?.extras,
              totalRuns: stored?.totalRuns,
              legal: stored?.legal,
              wicket: stored?.wicket,
            },
            score: stored?.scoreAfterDelivery ?? cachedBall?.score ?? null,
          });
        if (socket.readyState !== WebSocket.OPEN) return;
        socket.send(payload);
        meta.lastDeliveredSeq = seq;
        expectedSeq += 1;
      }
      if (expectedSeq !== upper + 1) {
        throw new Error(`Replay sequence gap at ${expectedSeq}`);
      }
      cursor = upper;
    }
  }

  private async fillGap(
    socket: WebSocket,
    meta: SocketMeta,
    matchId: string,
    gapStart: number,
    gapEnd: number,
  ): Promise<void> {
    await this.replayRange(socket, meta, matchId, gapStart - 1, gapEnd);
  }

  /** Called from outbox-redis flow, dispatches to connected sockets. */
  private broadcastFromRedis(channel: string, message: string): void {
    const expectedChannel = /^krikbuzz:match:(.+)$/.exec(channel);
    if (!expectedChannel) return;
    const matchId = expectedChannel[1];

    let payload: BallPayload;
    try {
      payload = JSON.parse(message) as BallPayload;
    } catch {
      return;
    }

    const isBall = payload.type === "ball";
    for (const [socket, meta] of this.sockets.entries()) {
      if (meta.matchId !== matchId) continue;
      if (isBall) {
        const seq = payload.seq;
        if (meta.mode === "replay") {
          // Buffer for later, in seq order, bounded.
          if (seq > meta.lastDeliveredSeq) {
            meta.buffer.set(seq, message);
            if (meta.buffer.size > 500) {
              socket.close(1013, "buffer-overflow-retry");
              this.sockets.delete(socket);
            }
          }
          continue;
        }
        // Live mode: enforce in-order delivery.
        if (seq <= meta.lastDeliveredSeq) continue; // duplicate
        if (meta.reconciling || seq > meta.lastDeliveredSeq + 1) {
          meta.buffer.set(seq, message);
          if (meta.buffer.size > 500) {
            socket.close(1013, "buffer-overflow-retry");
            this.sockets.delete(socket);
            continue;
          }
          if (!meta.reconciling) {
            meta.reconciling = true;
            void this.drainLiveBuffer(socket, meta, matchId);
          }
          continue;
        }
        socket.send(message);
        meta.lastDeliveredSeq = seq;
        const commitTs = (payload as { commitTs?: number }).commitTs;
        this.observeBroadcastLatency(commitTs);
      } else {
        // Non-ball events (chat, commentary, leaderboard, innings_summary, match_cycle)
        socket.send(message);
      }
    }
  }

  private async drainLiveBuffer(
    socket: WebSocket,
    meta: SocketMeta,
    matchId: string,
  ): Promise<void> {
    try {
      while (meta.buffer.size > 0 && socket.readyState === WebSocket.OPEN) {
        const [seq, message] = [...meta.buffer.entries()].sort(
          (a, b) => a[0] - b[0],
        )[0];
        if (seq <= meta.lastDeliveredSeq) {
          meta.buffer.delete(seq);
          continue;
        }
        if (seq > meta.lastDeliveredSeq + 1) {
          await this.fillGap(
            socket,
            meta,
            matchId,
            meta.lastDeliveredSeq + 1,
            seq - 1,
          );
        }
        if (seq !== meta.lastDeliveredSeq + 1) {
          throw new Error(`Live sequence gap at ${meta.lastDeliveredSeq + 1}`);
        }
        socket.send(message);
        meta.lastDeliveredSeq = seq;
        meta.buffer.delete(seq);
        this.observeBroadcastLatency(
          (JSON.parse(message) as BallPayload).commitTs,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Gap fill failed: ${err instanceof Error ? err.name : "unknown error"}`,
      );
      socket.close(1013, "gap-fill-failed-retry");
    } finally {
      meta.reconciling = false;
      if (meta.buffer.size > 0 && socket.readyState === WebSocket.OPEN) {
        const firstSeq = Math.min(...meta.buffer.keys());
        if (firstSeq <= meta.lastDeliveredSeq + 1) {
          meta.reconciling = true;
          void this.drainLiveBuffer(socket, meta, matchId);
        }
      }
    }
  }

  private async reconcileAll(): Promise<void> {
    const byMatch = new Map<
      string,
      { socket: WebSocket; meta: SocketMeta }[]
    >();
    for (const [socket, meta] of this.sockets.entries()) {
      if (!meta.matchId) continue;
      const list = byMatch.get(meta.matchId) ?? [];
      list.push({ socket, meta });
      byMatch.set(meta.matchId, list);
    }
    for (const [matchId, list] of byMatch.entries()) {
      let targets: { socket: WebSocket; meta: SocketMeta }[] = [];
      try {
        const highWater = await this.readHighWater(matchId);
        targets = list.filter(
          ({ meta }) =>
            meta.mode === "live" &&
            !meta.reconciling &&
            meta.lastDeliveredSeq < highWater,
        );
        if (targets.length === 0) continue;
        const earliest = targets.reduce(
          (min, { meta }) => Math.min(min, meta.lastDeliveredSeq),
          Number.POSITIVE_INFINITY,
        );
        for (const { meta } of targets) meta.reconciling = true;
        const batchSize = this.config.get<number>("WS_REPLAY_BATCH") as number;
        let cursor = earliest;
        while (cursor < highWater) {
          const upper = Math.min(cursor + batchSize, highWater);
          const balls = await this.deliveries
            .find({ matchId, seq: { $gt: cursor, $lte: upper } })
            .sort({ seq: 1 })
            .lean()
            .exec();
          if (balls.length !== upper - cursor) {
            throw new Error(`Reconciliation sequence gap at ${cursor + 1}`);
          }
          for (const ball of balls) {
            for (const { socket, meta } of targets) {
              if (ball.seq <= meta.lastDeliveredSeq) continue;
              if (ball.seq !== meta.lastDeliveredSeq + 1) {
                throw new Error(
                  `Reconciliation sequence gap at ${meta.lastDeliveredSeq + 1}`,
                );
              }
              if (socket.readyState !== WebSocket.OPEN) continue;
              socket.send(
                JSON.stringify({
                  type: "ball",
                  matchId,
                  seq: ball.seq,
                  cycle: ball.cycle,
                  innings: ball.innings,
                  commitTs: commitTimestamp(ball),
                  ball: {
                    seq: ball.seq,
                    over: ball.over,
                    ballInOver: ball.ballInOver,
                    batterId: ball.batterId,
                    bowlerId: ball.bowlerId,
                    runsOffBat: ball.runsOffBat,
                    extras: ball.extras,
                    totalRuns: ball.totalRuns,
                    legal: ball.legal,
                    wicket: ball.wicket,
                  },
                  score: ball.scoreAfterDelivery ?? null,
                }),
              );
              this.observeBroadcastLatency(commitTimestamp(ball));
              meta.lastDeliveredSeq = ball.seq;
            }
          }
          cursor = upper;
        }
        for (const { socket, meta } of targets) {
          if (meta.buffer.size > 0 && socket.readyState === WebSocket.OPEN) {
            await this.drainLiveBuffer(socket, meta, matchId);
          } else {
            meta.reconciling = false;
          }
        }
      } catch (err) {
        this.logger.warn(
          `Mongo reconciliation failed: ${err instanceof Error ? err.name : "unknown error"}`,
        );
        for (const { socket, meta } of targets) {
          meta.reconciling = false;
          if (socket.readyState === WebSocket.OPEN) {
            socket.close(1013, "reconciliation-failed-retry");
          }
        }
      }
    }
  }

  private sweepDeadSockets(): void {
    let removed = false;
    for (const [socket, meta] of this.sockets.entries()) {
      if (!meta.isAlive) {
        socket.terminate();
        this.sockets.delete(socket);
        removed = true;
        continue;
      }
      meta.isAlive = false;
      try {
        socket.ping();
      } catch {
        // Ignore.
      }
    }
    if (removed) wsConnections.set(this.sockets.size);
  }

  private observeBroadcastLatency(commitTs?: number): void {
    if (commitTs !== undefined && Number.isFinite(commitTs)) {
      ballBroadcastLatency.observe(Math.max(0, Date.now() - commitTs) / 1000);
    }
  }
}
