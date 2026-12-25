import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Match,
  MatchDocument,
  Delivery,
  DeliveryDocument,
  InningsSummary,
  InningsSummaryDocument,
  Commentary,
  CommentaryDocument,
} from '../database/schemas';
import { runRate as calcRunRate, oversFromBalls } from '../scoring/scoring.engine';

@Injectable()
export class MatchesService {
  constructor(
    @InjectModel(Match.name) private readonly matches: Model<MatchDocument>,
    @InjectModel(Delivery.name) private readonly deliveries: Model<DeliveryDocument>,
    @InjectModel(InningsSummary.name)
    private readonly summaries: Model<InningsSummaryDocument>,
    @InjectModel(Commentary.name)
    private readonly commentaryModel: Model<CommentaryDocument>,
  ) {}

  toPublicMatch(m: MatchDocument) {
    return {
      publicId: m.publicId,
      teamA: m.teamA,
      teamB: m.teamB,
      status: m.status,
      cycle: m.cycle,
      innings: m.innings,
      over: m.over,
      runs: m.runs,
      wickets: m.wickets,
      legalBalls: m.legalBalls,
      overs: oversFromBalls(m.legalBalls),
      extras: m.extras,
      runRate: calcRunRate(m.runs, m.legalBalls),
      currentBatters: m.currentBatters,
      currentBowler: m.currentBowler,
      lastSeq: m.lastSeq,
    };
  }

  async listMatches() {
    const all = await this.matches.find().sort({ publicId: 1 }).lean().exec();
    return all.map((m) => this.toPublicMatch(m as MatchDocument));
  }

  async getMatch(publicId: string) {
    const m = await this.matches.findOne({ publicId }).lean().exec();
    if (!m) throw new NotFoundException('Match not found');
    return this.toPublicMatch(m as MatchDocument);
  }

  async getBalls(publicId: string, since: number) {
    return this.deliveries
      .find({ matchId: publicId, seq: { $gt: since } })
      .sort({ seq: 1 })
      .lean()
      .exec();
  }

  async getScorecard(publicId: string) {
    const m = await this.matches.findOne({ publicId }).lean().exec();
    if (!m) throw new NotFoundException('Match not found');
    const doc = m as MatchDocument & { scoreSnapshot?: Record<string, unknown> };
    return {
      publicId: doc.publicId,
      cycle: doc.cycle,
      innings: doc.innings,
      teamA: doc.teamA,
      teamB: doc.teamB,
      runs: doc.runs,
      wickets: doc.wickets,
      legalBalls: doc.legalBalls,
      overs: oversFromBalls(doc.legalBalls),
      extras: doc.extras,
      runRate: calcRunRate(doc.runs, doc.legalBalls),
      scoreSnapshot: doc.scoreSnapshot ?? null,
    };
  }

  async getCommentary(publicId: string, limit = 50) {
    return this.commentaryModel
      .find({ matchId: publicId })
      .sort({ seq: -1 })
      .limit(limit)
      .lean()
      .exec();
  }

  async getCommentaryForSeq(publicId: string, seq: number) {
    const c = await this.commentaryModel
      .findOne({ matchId: publicId, seq })
      .lean()
      .exec();
    if (!c) throw new NotFoundException('Commentary not found for that ball');
    return c;
  }

  async getInningsSummary(publicId: string) {
    const s = await this.summaries
      .find({ matchId: publicId })
      .sort({ cycle: -1, innings: -1 })
      .lean()
      .exec();
    return s;
  }
}
