import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { ConfigService } from "@nestjs/config";
import { Model, ClientSession } from "mongoose";
import { randomUUID } from "crypto";
import {
  Match,
  MatchDocument,
  Delivery,
  DeliveryDocument,
  OverState,
  OverStateDocument,
  OutboxEvent,
  OutboxEventDocument,
  SimulatorLease,
  SimulatorLeaseDocument,
  Commentary,
  CommentaryDocument,
} from "../database/schemas";
import {
  applyDelivery,
  emptyScoreState,
  isInningsComplete,
  runRate,
  oversFromBalls,
  ScoreState,
  DismissalKind,
  ExtraKind,
} from "../scoring/scoring.engine";
import { simulatorHeartbeat, simulatorRuntime } from "../observability/metrics";
import { PredictionsService } from "../predictions/predictions.service";
import { OutboxService } from "../outbox/outbox.service";
import { fallbackCommentaryText } from "../ai/commentary.util";

const OVER_LIMIT = 20; // per innings in a cycle
const DEMO_PUBLIC_ID = "demo";

export interface DeterministicRoll {
  runsOffBat: number;
  extra: ExtraKind | null;
  extraRuns: number;
  legal: boolean;
  wicket: { playerOut: string; kind: DismissalKind } | null;
}

class SimulatorLeaseConflict extends Error {}

/** Deterministic pseudo-random generator for tests and reproducibility. */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function rollDelivery(
  rng: () => number,
  striker: string,
): DeterministicRoll {
  const r = rng();
  // Weighted outcome table.
  if (r < 0.32)
    return {
      runsOffBat: 0,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.61)
    return {
      runsOffBat: 1,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.7)
    return {
      runsOffBat: 2,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.71)
    return {
      runsOffBat: 3,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.82)
    return {
      runsOffBat: 4,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.88)
    return {
      runsOffBat: 6,
      extra: null,
      extraRuns: 0,
      legal: true,
      wicket: null,
    };
  if (r < 0.91)
    return {
      runsOffBat: 0,
      extra: "wide",
      extraRuns: 1,
      legal: false,
      wicket: null,
    };
  if (r < 0.93)
    return {
      runsOffBat: 0,
      extra: "noball",
      extraRuns: 1,
      legal: false,
      wicket: null,
    };
  if (r < 0.94)
    return {
      runsOffBat: 0,
      extra: "bye",
      extraRuns: 1,
      legal: true,
      wicket: null,
    };
  if (r < 0.95)
    return {
      runsOffBat: 0,
      extra: "legbye",
      extraRuns: 1,
      legal: true,
      wicket: null,
    };
  // wicket
  const kinds: DismissalKind[] = [
    "bowled",
    "caught",
    "lbw",
    "runout",
    "stumped",
    "hitwicket",
  ];
  const kind = kinds[Math.floor(rng() * kinds.length)];
  return {
    runsOffBat: 0,
    extra: null,
    extraRuns: 0,
    legal: true,
    wicket: { playerOut: striker, kind },
  };
}

@Injectable()
export class SimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SimulatorService.name);
  private readonly instanceId = randomUUID();
  private tickTimer: NodeJS.Timeout | null = null;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private activeTick: Promise<void> | null = null;
  private shuttingDown = false;
  private readonly startedAt = Date.now();
  private lastWatchdogRestartAt = 0;
  private readonly seed: number;

  constructor(
    @InjectModel(Match.name) private readonly matches: Model<MatchDocument>,
    @InjectModel(Delivery.name)
    private readonly deliveries: Model<DeliveryDocument>,
    @InjectModel(OverState.name)
    private readonly overStates: Model<OverStateDocument>,
    @InjectModel(OutboxEvent.name)
    private readonly outbox: Model<OutboxEventDocument>,
    @InjectModel(Commentary.name)
    private readonly commentary: Model<CommentaryDocument>,
    @InjectModel(SimulatorLease.name)
    private readonly leases: Model<SimulatorLeaseDocument>,
    private readonly config: ConfigService,
    private readonly predictions: PredictionsService,
    private readonly outboxPublisher: OutboxService,
  ) {
    const configuredSeed = this.config.get<number>("SIMULATOR_SEED") ?? 1;
    this.seed = Number.isFinite(configuredSeed) ? configuredSeed : 1;
  }

  onModuleInit(): void {
    if (this.config.get<boolean>("SIMULATOR_ENABLED") === false) {
      this.logger.log("Simulator disabled by configuration");
      simulatorRuntime.running = false;
      return;
    }
    const interval = this.config.get<number>("SIMULATOR_INTERVAL_MS") ?? 1000;
    simulatorRuntime.running = true;
    void this.loadLastBallTimestamp();
    this.startTicking(interval);
    this.watchdogTimer = setInterval(() => this.watchdog(interval), 2000);
    this.watchdogTimer.unref();
  }

  startByAdmin(): { running: true } {
    this.shuttingDown = false;
    const interval = this.config.get<number>("SIMULATOR_INTERVAL_MS") ?? 1000;
    simulatorRuntime.running = true;
    if (!this.watchdogTimer) {
      this.watchdogTimer = setInterval(() => this.watchdog(interval), 2000);
      this.watchdogTimer.unref();
    }
    this.startTicking(interval);
    return { running: true };
  }

  async stopByAdmin(): Promise<{ running: false }> {
    simulatorRuntime.running = false;
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = null;
    await this.activeTick;
    return { running: false };
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    await this.activeTick;
    simulatorRuntime.running = false;
  }

  private startTicking(interval: number): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    void this.safeTick();
    this.tickTimer = setInterval(
      () => void this.safeTick(),
      // Mongo transactions can take over a second. Poll at 500ms so the next
      // tick starts promptly after the active transaction releases its slot.
      Math.min(interval, 500),
    );
    this.tickTimer.unref();
    this.logger.log("Simulator tick interval started");
  }

  private async safeTick(): Promise<void> {
    if (this.shuttingDown || this.activeTick) return;
    let timeout: NodeJS.Timeout | undefined;
    const work = this.tick();
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error("Simulator tick exceeded 8 second watchdog")),
        8000,
      );
    });
    this.activeTick = Promise.race([work, deadline])
      .then(() => {
        simulatorRuntime.lastTickAt = Date.now();
        simulatorRuntime.lastTickError = null;
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        simulatorRuntime.lastTickError = message;
        this.logger.error(err instanceof Error ? err.stack : message);
      })
      .finally(() => {
        if (timeout) clearTimeout(timeout);
      });
    try {
      await this.activeTick;
    } finally {
      this.activeTick = null;
    }
  }

  private async loadLastBallTimestamp(): Promise<void> {
    try {
      const last = await this.deliveries
        .findOne({ matchId: DEMO_PUBLIC_ID })
        .sort({ seq: -1 })
        .select({ commitTs: 1 })
        .lean()
        .exec();
      if (typeof last?.commitTs === "number") {
        simulatorRuntime.lastBallAt = Math.max(
          simulatorRuntime.lastBallAt ?? 0,
          last.commitTs,
        );
      }
    } catch (error) {
      simulatorRuntime.lastTickError =
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error);
    }
  }

  private watchdog(interval: number): void {
    if (this.shuttingDown || !simulatorRuntime.running) return;
    const now = Date.now();
    const baseline = simulatorRuntime.lastBallAt ?? this.startedAt;
    if (now - baseline < 10_000 || now - this.lastWatchdogRestartAt < 10_000)
      return;
    this.lastWatchdogRestartAt = now;
    const message = `No committed ball for ${Math.floor((now - baseline) / 1000)} seconds; restarting simulator timer`;
    simulatorRuntime.lastTickError = message;
    this.logger.error(message);
    this.startTicking(interval);
  }

  async tick(): Promise<void> {
    if (this.shuttingDown) return;
    const match = await this.matches
      .findOne({ publicId: DEMO_PUBLIC_ID })
      .exec();
    if (!match) return; // seed hasn't run
    if (match.status === "completed") {
      await this.startNewCycle(match);
      return;
    }
    await this.simulateOneDelivery(DEMO_PUBLIC_ID);
  }

  async startNewCycle(match: MatchDocument, force = false): Promise<void> {
    const session = await this.matches.startSession();
    let rolled = false;
    try {
      await session.withTransaction(async () => {
        const res = await this.matches
          .updateOne(
            {
              publicId: match.publicId,
              cycle: match.cycle,
              status: force ? match.status : "completed",
            },
            {
              $inc: { cycle: 1, version: 1 },
              $set: {
                innings: 1,
                over: 0,
                runs: 0,
                wickets: 0,
                legalBalls: 0,
                extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
                currentBatters: null,
                currentBowler: null,
                scoreSnapshot: null,
                status: "live",
              },
            },
            { session },
          )
          .exec();
        if (res.modifiedCount === 0) return;
        rolled = true;
        await this.outbox.create(
          [
            {
              eventId: `cycle:${match.publicId}:${match.cycle + 1}`,
              matchId: match.publicId,
              type: "match_cycle",
              seq: match.lastSeq,
              payload: {
                type: "match_cycle",
                matchId: match.publicId,
                cycle: match.cycle + 1,
              },
            },
          ],
          { session, ordered: true },
        );
      });
      if (rolled) this.logger.log("Match cycle rollover completed");
    } finally {
      await session.endSession();
    }
  }

  async startCycleByAdmin(publicId: string): Promise<{ cycle: number }> {
    const match = await this.matches.findOne({ publicId }).exec();
    if (!match) throw new NotFoundException("Match not found");
    await this.startNewCycle(match, true);
    const updated = await this.matches.findOne({ publicId }).select({ cycle: 1 }).lean().exec();
    return { cycle: updated?.cycle ?? match.cycle };
  }

  /** Advances the match by one delivery using a transaction. */
  async simulateOneDelivery(
    publicId: string,
    manual = false,
  ): Promise<unknown> {
    const session = await this.matches.startSession();
    try {
      const result = await session.withTransaction(
        async () => this.tickInTransaction(publicId, session, manual),
        {
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" },
        },
      );
      if (!("seq" in result)) return result;

      simulatorRuntime.lastBallAt = result.commitTs;
      simulatorRuntime.lastTickAt = Date.now();
      simulatorRuntime.lastTickError = null;
      simulatorHeartbeat.set(Math.floor(Date.now() / 1000));
      void this.outboxPublisher.publishPending().catch((error: unknown) => {
        this.logger.error(error instanceof Error ? error.stack : String(error));
      });
      return result;
    } catch (error) {
      if (error instanceof SimulatorLeaseConflict) {
        return { skipped: "lease-not-held" };
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  private async tickInTransaction(
    publicId: string,
    session: ClientSession,
    manual: boolean,
  ): Promise<
    | { seq: number; delivery: DeliveryDocument; commitTs: number }
    | { skipped: string }
  > {
    // Distributed lease with fencing.
    const fenceToken = manual
      ? null
      : await this.acquireLease(publicId, this.instanceId, session);
    if (!manual && !fenceToken) return { skipped: "lease-not-held" };

    const match = await this.matches
      .findOne({ publicId })
      .session(session)
      .exec();
    if (!match) throw new NotFoundException("Match not found");

    // The final match write claims this version in the same transaction.
    const expectedVersion = match.version;

    const newSeq = match.lastSeq + 1;

    // Ensure score state is initialised.
    let scoreState = match.scoreSnapshot as unknown as ScoreState | null;
    if (!scoreState) {
      const battingRoster = match.innings === 1 ? match.rosterA : match.rosterB;
      const bowlingRoster = match.innings === 1 ? match.rosterB : match.rosterA;
      const striker = battingRoster[0]?.id;
      const nonStriker = battingRoster[1]?.id;
      const bowler = bowlingRoster[0]?.id;
      if (!striker || !nonStriker || !bowler) {
        throw new Error(
          `Demo match requires rosters for innings ${match.innings}`,
        );
      }
      scoreState = emptyScoreState(striker, nonStriker, 1);
      const existing = await this.deliveries
        .find({ matchId: publicId, cycle: match.cycle, innings: match.innings })
        .sort({ seq: 1 })
        .session(session)
        .lean()
        .exec();
      for (const delivery of existing) {
        const extras = delivery.extras;
        const extra = extras.wide
          ? "wide"
          : extras.noball
            ? "noball"
            : extras.bye
              ? "bye"
              : extras.legbye
                ? "legbye"
                : null;
        const extraRuns =
          extras.wide + extras.noball + extras.bye + extras.legbye;
        const batter = scoreState.striker;
        const rebuilt = applyDelivery(
          scoreState,
          {
            runsOffBat: delivery.runsOffBat,
            extra,
            extraRuns,
            legal: delivery.legal,
            wicket:
              (delivery.wicket as {
                playerOut: string;
                kind: DismissalKind;
              } | null) ?? null,
          },
          batter,
          delivery.bowlerId,
        );
        scoreState = rebuilt.nextState;
        this.substituteBatter(scoreState, match);
      }
    }

    const striker = scoreState.striker;
    const bowlingRoster = match.innings === 1 ? match.rosterB : match.rosterA;
    const bowler = match.currentBowler ?? bowlingRoster[0]?.id;
    if (!bowler || !striker) {
      throw new Error(
        `Demo match has no active batter or bowler for innings ${match.innings}`,
      );
    }
    const cycleSeed = this.seed + match.cycle * 1_000_003;
    const rng = seededRandom(cycleSeed + match.lastSeq);
    const roll = rollDelivery(rng, striker);
    const commitTs = Date.now();

    const result = applyDelivery(scoreState, roll, striker, bowler);
    const nextState = result.nextState;
    const overCompleted = result.delivery.overCompleted;
    const currentOver = scoreState.currentOver;
    const overKey = {
      matchId: publicId,
      cycle: match.cycle,
      innings: match.innings,
      over: currentOver,
    };
    const overState = await this.overStates
      .findOneAndUpdate(
        overKey,
        [
          {
            $set: {
              ...overKey,
              totalRuns: {
                $add: [
                  { $ifNull: ["$totalRuns", 0] },
                  result.delivery.totalRuns,
                ],
              },
              status: "locked",
            },
          },
        ],
        { upsert: true, new: true, session },
      )
      .lean()
      .exec();
    const totalOverRuns = overState?.totalRuns ?? result.delivery.totalRuns;

    // Innings end?
    const inningsEnded = isInningsComplete(nextState, OVER_LIMIT);

    // Substitute wicket placeholder from roster.
    this.substituteBatter(nextState, match);

    const ballInOver = (match.legalBalls % 6) + 1;

    const deliveryDoc = await this.deliveries.create(
      [
        {
          matchId: publicId,
          seq: newSeq,
          cycle: match.cycle,
          innings: match.innings,
          over: scoreState.currentOver,
          ballInOver,
          batterId: striker,
          bowlerId: bowler,
          runsOffBat: roll.runsOffBat,
          extras: {
            wide: roll.extra === "wide" ? 1 : 0,
            noball: roll.extra === "noball" ? 1 : 0,
            bye: roll.extra === "bye" ? roll.extraRuns : 0,
            legbye: roll.extra === "legbye" ? roll.extraRuns : 0,
          },
          totalRuns: result.delivery.totalRuns,
          legal: roll.legal,
          wicket: roll.wicket,
          scoreAfterDelivery: {
            runs: nextState.runs,
            wickets: nextState.wickets,
            legalBalls: nextState.legalBalls,
            overs: oversFromBalls(nextState.legalBalls),
            runRate: runRate(nextState.runs, nextState.legalBalls),
          },
          seedRoll: {
            runsOffBat: roll.runsOffBat,
            extraRuns: roll.extraRuns,
          },
          commitTs,
        },
      ],
      { session, ordered: true },
    );

    // Update match snapshot atomically with the delivery write.
    const cycleEnded = inningsEnded && match.innings >= 2;
    let matchUpdate: Record<string, unknown>;
    if (inningsEnded && match.innings < 2) {
      matchUpdate = {
        lastSeq: newSeq,
        innings: match.innings + 1,
        over: 0,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
        currentBatters: null,
        currentBowler: null,
        scoreSnapshot: null,
        status: "live",
      };
    } else if (cycleEnded) {
      matchUpdate = {
        lastSeq: newSeq,
        cycle: match.cycle + 1,
        innings: 1,
        over: 0,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
        currentBatters: null,
        currentBowler: null,
        scoreSnapshot: null,
        status: "live",
      };
    } else {
      matchUpdate = {
        lastSeq: newSeq,
        runs: nextState.runs,
        wickets: nextState.wickets,
        legalBalls: nextState.legalBalls,
        extras: nextState.extras,
        over: overCompleted ? scoreState.currentOver : match.over,
        currentBatters: {
          striker: nextState.striker,
          nonStriker: nextState.nonStriker,
        },
        currentBowler: bowler,
        scoreSnapshot: nextState,
        status: inningsEnded ? "completed" : match.status,
      };
    }
    const matchWrite = await this.matches
      .updateOne(
        { publicId, version: expectedVersion },
        {
          $inc: { version: 1 },
          $set: {
            ...matchUpdate,
          },
        },
        { session },
      )
      .exec();
    if (matchWrite.modifiedCount !== 1) {
      throw new Error("Match version changed while committing delivery");
    }

    // Persist outbox event for the ball.
    const commentaryText = fallbackCommentaryText({
      runsOffBat: roll.runsOffBat,
      extras: deliveryDoc[0].extras,
      totalRuns: result.delivery.totalRuns,
      legal: roll.legal,
      wicket: roll.wicket,
    });
    await this.outbox.create(
      [
        {
          eventId: `ball:${publicId}:${newSeq}`,
          matchId: publicId,
          type: "ball",
          seq: newSeq,
          payload: {
            type: "ball",
            matchId: publicId,
            seq: newSeq,
            commitTs,
            cycle: match.cycle,
            innings: match.innings,
            over: scoreState.currentOver,
            ball: {
              seq: newSeq,
              over: scoreState.currentOver,
              ballInOver,
              batterId: striker,
              bowlerId: bowler,
              runsOffBat: roll.runsOffBat,
              extras: deliveryDoc[0].extras,
              totalRuns: result.delivery.totalRuns,
              legal: roll.legal,
              wicket: roll.wicket,
            },
            score: deliveryDoc[0].scoreAfterDelivery,
          },
        },
        {
          eventId: `commentary:${publicId}:${newSeq}:fallback`,
          matchId: publicId,
          type: "commentary",
          seq: newSeq,
          payload: {
            type: "commentary",
            matchId: publicId,
            seq: newSeq,
            cycle: match.cycle,
            text: commentaryText,
            source: "fallback",
          },
        },
        ...(cycleEnded
          ? [
              {
                eventId: `cycle:${publicId}:${match.cycle + 1}`,
                matchId: publicId,
                type: "match_cycle",
                seq: newSeq,
                payload: {
                  type: "match_cycle",
                  matchId: publicId,
                  cycle: match.cycle + 1,
                },
              },
            ]
          : []),
      ],
      { session, ordered: true },
    );

    if (overCompleted || inningsEnded) {
      await this.predictions.settleOver(
        publicId,
        match.cycle,
        match.innings,
        currentOver,
        totalOverRuns,
        session,
      );
      await this.outbox.create(
        [
          {
            eventId: `leaderboard:${publicId}:${match.cycle}:${match.innings}:${currentOver}`,
            matchId: publicId,
            type: "leaderboard",
            seq: newSeq,
            payload: {
              type: "leaderboard",
              matchId: publicId,
              cycle: match.cycle,
              innings: match.innings,
              over: currentOver,
            },
          },
        ],
        { session, ordered: true },
      );
    }

    if (inningsEnded) {
      await this.outbox.create(
        [
          {
            eventId: `innings-summary:${publicId}:${match.cycle}:${match.innings}`,
            matchId: publicId,
            type: "innings_summary_requested",
            seq: newSeq,
            payload: {
              matchId: publicId,
              cycle: match.cycle,
              innings: match.innings,
            },
          },
        ],
        { session, ordered: true },
      );
    }

    if (fenceToken) {
      const currentLease = await this.leases
        .findOne({
          matchId: publicId,
          owner: this.instanceId,
          fence: fenceToken,
          expiresAt: { $gt: new Date() },
        })
        .session(session)
        .lean()
        .exec();
      if (!currentLease)
        throw new Error("Simulator lease fencing token was superseded");
    }

    return { seq: newSeq, delivery: deliveryDoc[0], commitTs };
  }

  private substituteBatter(state: ScoreState, match: MatchDocument): void {
    if (state.striker !== "next-batter" && state.nonStriker !== "next-batter")
      return;
    const used = new Set(Object.keys(state.batterScores));
    const roster = match.innings === 1 ? match.rosterA : match.rosterB;
    const next = roster.find((p) => !used.has(p.id));
    const replacement = next?.id ?? "";
    if (state.striker === "next-batter") state.striker = replacement;
    if (state.nonStriker === "next-batter") state.nonStriker = replacement;
    if (replacement && !state.batterScores[replacement]) {
      state.batterScores[replacement] = {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
      };
    }
  }

  private async acquireLease(
    publicId: string,
    ownerId: string,
    session: ClientSession,
  ): Promise<number | null> {
    const leaseSeconds =
      this.config.get<number>("SIMULATOR_LEASE_SECONDS") ?? 15;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseSeconds * 1000);
    try {
      const lease = await this.leases
        .findOneAndUpdate(
          {
            matchId: publicId,
            $or: [
              { owner: ownerId },
              { expiresAt: { $lte: now } },
              { expiresAt: { $exists: false } },
              { expiresAt: null },
            ],
          },
          {
            $set: { owner: ownerId, expiresAt },
            $inc: { fence: 1 },
            $setOnInsert: { matchId: publicId },
          },
          { session, upsert: true, new: true, setDefaultsOnInsert: true },
        )
        .exec();
      return lease?.fence ?? null;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: number }).code === 11000
      ) {
        throw new SimulatorLeaseConflict(
          "Another simulator acquired the lease",
        );
      }
      throw error;
    }
  }
}
