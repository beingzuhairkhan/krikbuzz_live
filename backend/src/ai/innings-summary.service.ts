import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Delivery,
  DeliveryDocument,
  InningsSummary,
  InningsSummaryDocument,
  OutboxEvent,
  OutboxEventDocument,
} from "../database/schemas";
import { AiRouterService } from "./ai-router.service";

type Highlight = { title: string; detail: string };

@Injectable()
export class InningsSummaryService implements OnModuleInit {
  private readonly logger = new Logger(InningsSummaryService.name);

  constructor(
    @InjectModel(InningsSummary.name)
    private readonly summaries: Model<InningsSummaryDocument>,
    @InjectModel(Delivery.name)
    private readonly deliveries: Model<DeliveryDocument>,
    @InjectModel(OutboxEvent.name)
    private readonly outbox: Model<OutboxEventDocument>,
    private readonly ai: AiRouterService,
  ) {}

  onModuleInit(): void {
    void this.backfillCompletedInnings().catch((error: unknown) => {
      this.logger.error(
        `Completed innings summary backfill failed: ${
          error instanceof Error ? error.name : "unknown error"
        }`,
      );
    });
  }

  private async backfillCompletedInnings(): Promise<void> {
    const requests = this.outbox
      .find({ type: "innings_summary_requested" })
      .select({ eventId: 1, matchId: 1, payload: 1 })
      .lean()
      .cursor();
    for await (const event of requests) {
      const cycle = Number(event.payload.cycle);
      const innings = Number(event.payload.innings);
      if (!Number.isInteger(cycle) || !Number.isInteger(innings)) {
        throw new Error(`Invalid innings summary request ${event.eventId}`);
      }
      await this.generate(event.matchId, cycle, innings);
    }
    // Recover completed innings even if the original request event was lost.
    const groups = await this.deliveries
      .aggregate([
        {
          $group: {
            _id: { matchId: "$matchId", cycle: "$cycle", innings: "$innings" },
            balls: { $sum: 1 },
          },
        },
        { $sort: { "_id.matchId": 1, "_id.cycle": 1, "_id.innings": 1 } },
      ])
      .exec();
    const matches = new Map<string, { cycle: number; innings: number }>();
    for (const group of groups) {
      const key = group._id.matchId as string;
      const latest = matches.get(key);
      if (
        !latest ||
        group._id.cycle > latest.cycle ||
        (group._id.cycle === latest.cycle && group._id.innings > latest.innings)
      ) {
        matches.set(key, {
          cycle: group._id.cycle,
          innings: group._id.innings,
        });
      }
    }
    for (const group of groups) {
      const latest = matches.get(group._id.matchId as string);
      if (
        !latest ||
        group._id.cycle < latest.cycle ||
        (group._id.cycle === latest.cycle && group._id.innings < latest.innings)
      ) {
        await this.generate(
          group._id.matchId as string,
          group._id.cycle as number,
          group._id.innings as number,
        );
      }
    }
  }

  private computeHighlights(balls: DeliveryDocument[]): Highlight[] {
    const totalRuns = balls.reduce(
      (sum, ball) => sum + (ball.totalRuns ?? 0),
      0,
    );
    const wickets = balls.filter((ball) => ball.wicket).length;
    const extras = balls.reduce(
      (sum, ball) =>
        sum +
        ball.extras.wide +
        ball.extras.noball +
        ball.extras.bye +
        ball.extras.legbye,
      0,
    );
    const fours = balls.filter((ball) => ball.runsOffBat === 4).length;
    const sixes = balls.filter((ball) => ball.runsOffBat === 6).length;

    return [
      {
        title: "Innings total",
        detail: `${totalRuns} runs from ${balls.length} deliveries with ${wickets} wickets.`,
      },
      {
        title: "Extras",
        detail: `${extras} extra runs were recorded.`,
      },
      {
        title: "Boundaries",
        detail: `${fours} fours and ${sixes} sixes were hit.`,
      },
    ];
  }

  private parseHighlights(raw: string): Highlight[] | null {
    try {
      const trimmed = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/```$/, "");
      const value = JSON.parse(trimmed) as { highlights?: unknown };
      if (!Array.isArray(value.highlights) || value.highlights.length !== 3) {
        return null;
      }
      const highlights = value.highlights as Record<string, unknown>[];
      if (
        highlights.some(
          (item) =>
            typeof item.title !== "string" ||
            typeof item.detail !== "string" ||
            item.title.trim().length === 0 ||
            item.title.length > 60 ||
            item.detail.trim().length === 0 ||
            item.detail.length > 160,
        )
      ) {
        return null;
      }
      return highlights.map((item) => ({
        title: (item.title as string).trim(),
        detail: (item.detail as string).trim(),
      }));
    } catch {
      return null;
    }
  }

  private isGroundedSummary(raw: string, facts: Highlight[]): boolean {
    const parsed = this.parseHighlights(raw);
    if (!parsed) return false;
    const factText = facts
      .map((highlight) => `${highlight.title} ${highlight.detail}`)
      .join(" ");
    const allowedNumbers = new Set(factText.match(/\d+(?:\.\d+)?/g) ?? []);
    const allowedWords = new Set([
      ...(factText.toLowerCase().match(/[\p{L}]+/gu) ?? []),
      "the",
      "is",
      "are",
      "were",
      "was",
      "from",
      "with",
      "and",
      "of",
      "in",
      "recorded",
      "total",
      "runs",
      "deliveries",
      "wickets",
      "extras",
      "extra",
      "boundaries",
      "boundary",
      "hit",
      "scored",
      "innings",
    ]);

    return parsed.every((highlight) => {
      const text = `${highlight.title} ${highlight.detail}`;
      const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
      if (numbers.some((number) => !allowedNumbers.has(number))) return false;
      const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
      return words.every((word) => allowedWords.has(word));
    });
  }

  async generate(
    matchId: string,
    cycle: number,
    innings: number,
  ): Promise<void> {
    const existing = await this.summaries
      .findOne({ matchId, cycle, innings })
      .lean()
      .exec();
    if (
      Array.isArray(existing?.highlights) &&
      existing.highlights.length === 3 &&
      existing.highlights.every(
        (highlight) =>
          typeof highlight.title === "string" &&
          typeof highlight.detail === "string" &&
          highlight.title.trim().length > 0 &&
          highlight.detail.trim().length > 0,
      )
    )
      return;

    const balls = (await this.deliveries
      .find({ matchId, cycle, innings })
      .sort({ seq: 1 })
      .lean()
      .exec()) as DeliveryDocument[];
    const fallback = this.computeHighlights(balls);

    let highlights = fallback;
    let source: "ai" | "fallback" = "fallback";
    try {
      const result = await this.ai.complete({
        system:
          "Return exactly three short factual highlights as JSON. Use ONLY the facts supplied. " +
          "Do not add player names, events, or numbers.",
        user: JSON.stringify({ highlights: fallback }),
        json: true,
        maxTokens: 250,
        validate: (text) => this.isGroundedSummary(text, fallback),
      });
      const parsed = this.parseHighlights(result.text);
      if (!parsed) throw new Error("AI summary failed structured validation");
      highlights = parsed;
      source = "ai";
    } catch {
      highlights = fallback;
    }

    const session = await this.summaries.startSession();
    try {
      await session.withTransaction(async () => {
        await this.summaries
          .updateOne(
            { matchId, cycle, innings },
            { $set: { highlights, source } },
            { upsert: true, session },
          )
          .exec();
        await this.outbox
          .updateOne(
            { eventId: `innings-summary:${matchId}:${cycle}:${innings}` },
            {
              $set: {
                matchId,
                type: "innings_summary",
                seq: 0,
                payload: {
                  type: "innings_summary",
                  matchId,
                  cycle,
                  innings,
                  highlights,
                  source,
                },
              },
              $setOnInsert: {
                eventId: `innings-summary:${matchId}:${cycle}:${innings}`,
              },
            },
            { upsert: true, session },
          )
          .exec();
      });
    } catch (error) {
      const duplicate =
        typeof error === "object" &&
        error !== null &&
        (error as { code?: number }).code === 11000;
      if (!duplicate) throw error;
      const committed = await this.summaries
        .findOne({ matchId, cycle, innings })
        .lean()
        .exec();
      if (!committed) throw error;
    } finally {
      await session.endSession();
    }

    this.logger.log("Innings summary generated");
  }
}
