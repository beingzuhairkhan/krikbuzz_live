import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OutboxEvent, OutboxEventDocument } from '../database/schemas';
import { AiRouterService } from './ai-router.service';
import {
  Commentary,
  CommentaryDocument,
  Delivery,
  DeliveryDocument,
} from '../database/schemas';

@Injectable()
export class CommentaryService {
  private readonly logger = new Logger(CommentaryService.name);

  constructor(
    private readonly ai: AiRouterService,
    @InjectModel(Commentary.name) private readonly commentary: Model<CommentaryDocument>,
    @InjectModel(Delivery.name) private readonly deliveries: Model<DeliveryDocument>,
    @InjectModel(OutboxEvent.name) private readonly outbox: Model<OutboxEventDocument>,
  ) {}

  private buildPrompt(text: string): string {
    return [
      'You are a cricket commentator.',
      'Use ONLY the facts in the JSON below.',
      'Do NOT invent player names, runs, wickets, milestones, shot direction, weather, or crowd reactions.',
      'One short sentence, max 140 characters.',
      'Data:',
      text,
    ].join('\n');
  }

  private fallbackLine(delivery: Record<string, unknown>): string {
    const runs = Number(delivery.runsOffBat ?? 0);
    const extras = (delivery.extras ?? {}) as Record<string, number>;
    const extraTotal =
      (extras.wide ?? 0) + (extras.noball ?? 0) + (extras.bye ?? 0) + (extras.legbye ?? 0);
    const wicket = delivery.wicket as { kind?: string } | null | undefined;
    const legalBall = delivery.legal !== false;
    if (wicket) return `WICKET! ${wicket.kind} dismissal.`;
    if (runs === 6) return 'SIX! Maximum.';
    if (runs === 4) return 'FOUR! Boundary.';
    if (runs > 0) return `${runs} run${runs > 1 ? 's' : ''} off the delivery.`;
    if (extraTotal > 0) return `Extra: ${extraTotal} run${extraTotal > 1 ? 's' : ''}.`;
    if (legalBall) return 'Dot ball.';
    return 'Delivery completed.';
  }

  private extractJson(raw: string): unknown {
    const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
    return JSON.parse(trimmed);
  }

  private isGroundedCommentary(text: string, delivery: DeliveryDocument): boolean {
    if (text.trim().length === 0 || text.length > 140) return false;
    const extras = delivery.extras;
    const numbers = new Set(
      [
        delivery.runsOffBat,
        delivery.totalRuns,
        delivery.scoreAfterDelivery?.runs,
        delivery.scoreAfterDelivery?.wickets,
        delivery.scoreAfterDelivery?.legalBalls,
        extras.wide,
        extras.noball,
        extras.bye,
        extras.legbye,
      ].map(String),
    );
    if ((text.match(/\d+(?:\.\d+)?/g) ?? []).some((n) => !numbers.has(n))) {
      return false;
    }

    const allowedWords = new Set([
      'a',
      'the',
      'ball',
      'delivery',
      'completed',
      'extra',
      'extras',
      'run',
      'runs',
      'off',
      'wicket',
      'wickets',
      'dot',
      'boundary',
      'boundaries',
      'maximum',
      'dismissal',
      'bowled',
      'caught',
      'lbw',
      'runout',
      'stumped',
      'hitwicket',
      'wide',
      'no',
      'bye',
      'legbye',
      'score',
      'of',
      'at',
      'after',
      'with',
      'is',
      'and',
      'for',
      'single',
      'double',
      'triple',
      'four',
      'four!',
      'six',
      'six!',
    ]);
    const wicketKind = delivery.wicket?.kind.toLowerCase();
    if (wicketKind) allowedWords.add(wicketKind);
    const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
    if (words.some((word) => !allowedWords.has(word))) return false;

    if (/\b(?:six|maximum)\b/i.test(text) && delivery.runsOffBat !== 6) return false;
    if (/\b(?:four|boundary|boundaries)\b/i.test(text) && ![4, 6].includes(delivery.runsOffBat)) {
      return false;
    }
    if (/\bdot\b/i.test(text) && (delivery.totalRuns !== 0 || !delivery.legal)) {
      return false;
    }
    if (/\bwicket\b/i.test(text) && !delivery.wicket) return false;
    if (/\bwide\b/i.test(text) && extras.wide === 0) return false;
    if (/\bno[- ]?ball\b/i.test(text) && extras.noball === 0) return false;
    if (/\bbye\b/i.test(text) && extras.bye === 0) return false;
    if (/\blegbye\b/i.test(text) && extras.legbye === 0) return false;
    if (/\bsingle\b/i.test(text) && delivery.totalRuns !== 1) return false;
    if (/\bdouble\b/i.test(text) && delivery.totalRuns !== 2) return false;
    if (/\btriple\b/i.test(text) && delivery.totalRuns !== 3) return false;
    return true;
  }

  /** Generates AI commentary for one delivery. Safe to retry (upsert). */
  async generateForDelivery(matchId: string, seq: number): Promise<void> {
    const delivery = await this.deliveries
      .findOne({ matchId, seq })
      .lean()
      .exec();
    if (!delivery) {
      throw new Error(`Commentary delivery ${matchId}#${seq} was not found`);
    }
    const existing = await this.commentary
      .findOne({ matchId, seq })
      .lean()
      .exec();
    if (existing && existing.source === 'ai') return;

    const facts = JSON.stringify({
      runsOffBat: delivery.runsOffBat,
      extras: delivery.extras,
      totalRuns: delivery.totalRuns,
      legal: delivery.legal,
      wicket: delivery.wicket,
      score: delivery.scoreAfterDelivery,
    });

    let text: string;
    let source: 'ai' | 'fallback' = 'ai';
    let generationFailed = false;
    try {
      const result = await this.ai.complete({
        system: this.buildPrompt(facts),
        user: facts,
        json: false,
        maxTokens: 80,
        validate: (candidate) =>
          this.isGroundedCommentary(candidate.trim(), delivery as DeliveryDocument),
      });
      text = result.text.trim().slice(0, 240);
    } catch {
      text = this.fallbackLine(delivery as unknown as Record<string, unknown>);
      source = 'fallback';
      generationFailed = true;
    }

    const session = await this.commentary.startSession();
    let existingAi = false;
    try {
      await session.withTransaction(async () => {
        const current = await this.commentary
          .findOne({ matchId, seq })
          .session(session)
          .exec();
        if (current?.source === 'ai') {
          existingAi = true;
          return;
        }
        if (current?.source === source && current.text === text) return;

        await this.commentary
          .updateOne(
            { matchId, seq },
            { $set: { text, source, cycle: delivery.cycle } },
            { upsert: true, session },
          )
          .exec();
        await this.outbox.create(
          [
            {
              eventId: `commentary:${matchId}:${seq}:${source}`,
              matchId,
              type: 'commentary',
              seq,
              payload: {
                type: 'commentary',
                matchId,
                seq,
                cycle: delivery.cycle,
                text,
                source,
              },
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
    if (generationFailed && !existingAi) {
      throw new Error(`Commentary AI unavailable for ${matchId}#${seq}; fallback persisted`);
    }
  }
}
