import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, ClientSession, Types } from "mongoose";
import {
  Match,
  MatchDocument,
  User,
  UserDocument,
  Prediction,
  PredictionDocument,
  OverState,
  OverStateDocument,
  LeaderboardEntry,
  LeaderboardEntryDocument,
} from "../database/schemas";
import { PredictionDto } from "../matches/matches.dto";
import { isBucket, scoreForPrediction } from "../common/utils/buckets";
import { IdempotencyService } from "../common/utils/idempotency.service";
import { JwtPayload } from "../auth/jwt-payload.interface";
import { badRequest, conflict } from "../common/errors/api.errors";

@Injectable()
export class PredictionsService {
  constructor(
    @InjectModel(Match.name) private readonly matches: Model<MatchDocument>,
    @InjectModel(Prediction.name)
    private readonly predictions: Model<PredictionDocument>,
    @InjectModel(OverState.name)
    private readonly overStates: Model<OverStateDocument>,
    @InjectModel(LeaderboardEntry.name)
    private readonly leaderboard: Model<LeaderboardEntryDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly idempotency: IdempotencyService,
  ) {}

  async submit(
    matchId: string,
    user: JwtPayload,
    dto: PredictionDto,
    idempotencyKey?: string,
  ): Promise<unknown> {
    if (!isBucket(dto.bucket)) {
      throw badRequest("Invalid bucket, must be one of 0-5, 6-10, 11+");
    }

    try {
      return await this.idempotency.execute(
        user.sub,
        "prediction",
        idempotencyKey,
        { matchId, innings: dto.innings, over: dto.over, bucket: dto.bucket },
        async (session) => {
          const match = await this.matches
            .findOne({ publicId: matchId })
            .session(session)
            .exec();
          if (!match) throw new NotFoundException("Match not found");
          if (match.status === "completed") {
            throw conflict("Match cycle is complete");
          }

          const currentOver = match.over + 1;
          const activeOver = await this.overStates
            .findOne({
              matchId,
              cycle: match.cycle,
              innings: match.innings,
              over: currentOver,
            })
            .select({ status: 1 })
            .session(session)
            .lean()
            .exec();
          const targetOver =
            activeOver && activeOver.status !== "open"
              ? currentOver + 1
              : currentOver;
          if (dto.over !== targetOver || dto.innings !== match.innings) {
            throw conflict(
              `Predictions are only accepted for the next over: innings ${match.innings} over ${targetOver}`,
            );
          }

          const overKey = {
            matchId,
            cycle: match.cycle,
            innings: match.innings,
            over: dto.over,
          };
          const overState = await this.overStates
            .findOneAndUpdate(
              { ...overKey, status: "open" },
              {
                $inc: { predictionCount: 1 },
                $setOnInsert: { ...overKey, status: "open" },
              },
              { session, upsert: true, new: true },
            )
            .exec();
          if (!overState || overState.status !== "open") {
            throw conflict(
              "Over already started or settled; predictions closed",
            );
          }

          const [created] = await this.predictions.create(
            [
              {
                ...overKey,
                userId: user.sub,
                bucket: dto.bucket,
              },
            ],
            { session, ordered: true },
          );
          return {
            id: String(created._id),
            matchId,
            cycle: match.cycle,
            innings: match.innings,
            over: dto.over,
            bucket: dto.bucket,
          };
        },
      );
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        (err as { code?: number }).code === 11000
      ) {
        throw conflict("You have already predicted for this over");
      }
      throw err;
    }
  }

  async myPredictions(matchId: string, user: JwtPayload): Promise<unknown> {
    return this.predictions
      .find({ matchId, userId: user.sub })
      .sort({ cycle: -1, innings: -1, over: -1 })
      .limit(100)
      .lean()
      .exec();
  }

  /** Settles completed overs and innings-ending partial overs transactionally. */
  async settleOver(
    matchId: string,
    cycle: number,
    innings: number,
    over: number,
    totalOverRuns: number,
    session?: ClientSession,
  ): Promise<void> {
    if (session) {
      await this.settleOverInTransaction(
        matchId,
        cycle,
        innings,
        over,
        totalOverRuns,
        session,
      );
      return;
    }

    const ownSession = await this.predictions.startSession();
    try {
      await ownSession.withTransaction(() =>
        this.settleOverInTransaction(
          matchId,
          cycle,
          innings,
          over,
          totalOverRuns,
          ownSession,
        ),
      );
    } finally {
      await ownSession.endSession();
    }
  }

  private async settleOverInTransaction(
    matchId: string,
    cycle: number,
    innings: number,
    over: number,
    totalOverRuns: number,
    session: ClientSession,
  ): Promise<void> {
    const overKey = { matchId, cycle, innings, over };
    const res = await this.overStates
      .updateOne(
        { ...overKey, status: { $in: ["open", "locked"] } },
        {
          $set: {
            status: "settled",
            totalRuns: totalOverRuns,
            settledAt: new Date(),
          },
        },
        { session },
      )
      .exec();
    if (res.modifiedCount === 0) return;

    const preds = await this.predictions.find(overKey).session(session).exec();

    const userIds = [...new Set(preds.map((prediction) => prediction.userId))];
    const objectIds = userIds.map((id) => {
      if (!Types.ObjectId.isValid(id)) {
        throw new Error(`Prediction has invalid user id: ${id}`);
      }
      return new Types.ObjectId(id);
    });
    const users = await this.users
      .find({ _id: { $in: objectIds } })
      .select({ name: 1 })
      .session(session)
      .lean()
      .exec();
    const names = new Map(users.map((user) => [String(user._id), user.name]));

    for (const p of preds) {
      if (p.points !== null && p.points !== undefined) continue;
      const pts = scoreForPrediction(
        totalOverRuns,
        p.bucket as "0-5" | "6-10" | "11+",
      );
      const settled = await this.predictions
        .updateOne(
          { _id: p._id, points: null },
          { $set: { points: pts, settledAt: new Date() } },
          { session },
        )
        .exec();
      if (settled.modifiedCount !== 1) continue;

      const userName = names.get(p.userId);
      if (!userName) {
        throw new Error(`Prediction owner ${p.userId} was not found`);
      }

      const inc = { points: pts, correctBuckets: pts === 10 ? 1 : 0 };
      await this.leaderboard
        .updateOne(
          { matchId, userId: p.userId },
          { $inc: inc, $setOnInsert: { user: { name: userName } } },
          { upsert: true, session },
        )
        .exec();
    }
  }

  async getLeaderboard(matchId: string): Promise<unknown> {
    const entries = await this.leaderboard
      .find({ matchId })
      .sort({ points: -1, correctBuckets: -1, userId: 1 })
      .limit(100)
      .lean()
      .exec();
    return entries.map((e, idx) => ({
      rank: idx + 1,
      userId: e.userId,
      userName:
        (e as LeaderboardEntryDocument & { user?: { name: string } }).user
          ?.name ?? "Fan",
      points: e.points,
      correctBuckets: e.correctBuckets,
    }));
  }
}
