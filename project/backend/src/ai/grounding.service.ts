import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Match,
  MatchDocument,
  Delivery,
  DeliveryDocument,
} from '../database/schemas';
import { AiRouterService } from './ai-router.service';
import { runRate, oversFromBalls } from '../scoring/scoring.engine';

export type AskIntent =
  | 'current_score'
  | 'top_scorer'
  | 'wickets'
  | 'run_rate'
  | 'overs'
  | 'batting_now'
  | 'bowling_now'
  | 'most_wickets'
  | 'boundaries'
  | 'unsupported';

interface MatchFacts {
  score: string;
  overs: string;
  runRate: number;
  topScorer: { id: string; runs: number } | null;
  mostWickets: { id: string; wickets: number } | null;
  boundaries: { id: string; fours: number; sixes: number } | null;
  striker: string | null;
  bowler: string | null;
}

@Injectable()
export class GroundingService {
  private readonly logger = new Logger(GroundingService.name);

  constructor(
    @InjectModel(Match.name) private readonly matches: Model<MatchDocument>,
    @InjectModel(Delivery.name) private readonly deliveries: Model<DeliveryDocument>,
    private readonly ai: AiRouterService,
  ) {}

  private detectIntent(q: string): AskIntent {
    const t = q.toLowerCase();
    if (/top ?scor|most runs|highest scor|leading run/.test(t)) return 'top_scorer';
    if (/how many wicket|wickets? (fallen|have fallen|down)|wicket count/.test(t)) return 'wickets';
    if (/run ?rate|current rate/.test(t)) return 'run_rate';
    if (/how many over|overs? (bowled|have been bowled)/.test(t)) return 'overs';
    if (/who is (batting|on strike)|batting now|at the crease/.test(t)) return 'batting_now';
    if (/who is bowling|bowling now|current bowler/.test(t)) return 'bowling_now';
    if (/most wickets|leading wicket|top wicket/.test(t)) return 'most_wickets';
    if (/boundar|fours|sixes/.test(t)) return 'boundaries';
    if (/score|runs/.test(t)) return 'current_score';
    return 'unsupported';
  }

  private playerById(match: MatchDocument, id: string): string {
    const all = [...match.rosterA, ...match.rosterB];
    return all.find((p) => p.id === id)?.name ?? id;
  }

  private async computeFacts(match: MatchDocument): Promise<MatchFacts> {
    const snapshot = (match.scoreSnapshot ?? null) as {
      batterScores?: Record<string, { runs: number; fours: number; sixes: number }>;
      bowlerScores?: Record<string, { wickets: number }>;
    } | null;

    let topScorer: MatchFacts['topScorer'] = null;
    let mostWickets: MatchFacts['mostWickets'] = null;
    let boundaries: MatchFacts['boundaries'] = null;

    if (snapshot?.batterScores) {
      const sorted = Object.entries(snapshot.batterScores).sort(
        (a, b) => b[1].runs - a[1].runs,
      );
      if (sorted.length > 0) topScorer = { id: sorted[0][0], runs: sorted[0][1].runs };
      const bySixes = Object.entries(snapshot.batterScores).sort(
        (a, b) => b[1].fours + b[1].sixes - (a[1].fours + a[1].sixes),
      );
      if (bySixes.length > 0) {
        boundaries = {
          id: bySixes[0][0],
          fours: bySixes[0][1].fours,
          sixes: bySixes[0][1].sixes,
        };
      }
    }
    if (snapshot?.bowlerScores) {
      const sorted = Object.entries(snapshot.bowlerScores).sort(
        (a, b) => b[1].wickets - a[1].wickets,
      );
      if (sorted.length > 0) mostWickets = { id: sorted[0][0], wickets: sorted[0][1].wickets };
    }

    return {
      score: `${match.runs}/${match.wickets}`,
      overs: oversFromBalls(match.legalBalls).toFixed(1),
      runRate: runRate(match.runs, match.legalBalls),
      topScorer,
      mostWickets,
      boundaries,
      striker: match.currentBatters?.striker ?? null,
      bowler: match.currentBowler ?? null,
    };
  }

  private deterministicAnswer(
    intent: AskIntent,
    match: MatchDocument,
    facts: MatchFacts,
  ): string {
    switch (intent) {
      case 'current_score':
        return `Current score: ${facts.score} after ${facts.overs} overs (run rate ${facts.runRate}).`;
      case 'top_scorer':
        if (!facts.topScorer || facts.topScorer.runs === 0) {
          return 'No runs scored yet in this innings.';
        }
        return `Top scorer: ${this.playerById(match, facts.topScorer.id)} with ${facts.topScorer.runs} runs.`;
      case 'wickets':
        return `${match.wickets} wicket${match.wickets === 1 ? '' : 's'} have fallen.`;
      case 'run_rate':
        return `Current run rate: ${facts.runRate}.`;
      case 'overs':
        return `${facts.overs} overs have been bowled.`;
      case 'batting_now':
        if (!match.currentBatters) return 'No batters are at the crease yet.';
        return `Batting: ${this.playerById(match, facts.striker ?? '')} and ${this.playerById(match, match.currentBatters.nonStriker)}.`;
      case 'bowling_now':
        if (!facts.bowler) return 'No bowler is bowling yet.';
        return `Bowling: ${this.playerById(match, facts.bowler)}.`;
      case 'most_wickets':
        if (!facts.mostWickets || facts.mostWickets.wickets === 0) {
          return 'No wickets have fallen yet in this innings.';
        }
        return `Most wickets: ${this.playerById(match, facts.mostWickets.id)} with ${facts.mostWickets.wickets}.`;
      case 'boundaries':
        if (!facts.boundaries || (facts.boundaries.fours + facts.boundaries.sixes === 0)) {
          return 'No boundaries hit yet in this innings.';
        }
        return `Most boundaries: ${this.playerById(match, facts.boundaries.id)} with ${facts.boundaries.fours} fours and ${facts.boundaries.sixes} sixes.`;
      default:
        return "I don't have enough match data to answer that question.";
    }
  }

  async ask(matchId: string, question: string): Promise<string> {
    const match = await this.matches.findOne({ publicId: matchId }).lean().exec();
    if (!match) return "I don't have enough match data to answer that question.";
    const m = match as MatchDocument;
    const intent = this.detectIntent(question);
    const facts = await this.computeFacts(m);

    if (intent === 'unsupported') {
      return "I don't have enough match data to answer that question.";
    }

    const deterministic = this.deterministicAnswer(intent, m, facts);
    // Try to phrase with AI, fall back to deterministic template on failure.
    try {
      const result = await this.ai.complete({
        system:
          'You are a cricket match assistant. Answer using ONLY the facts provided. ' +
          'Do not invent any numbers, player names, or events. If the facts do not ' +
          'contain the answer, say: "I don\'t have enough match data to answer that question." ' +
          'One sentence, max 200 characters.',
        user: `Question: ${question}\nFacts: ${JSON.stringify({ intent, ...facts })}`,
        json: false,
        maxTokens: 120,
      });
      const answer = result.text.trim().slice(0, 200);
      if (!this.isGroundedPhrase(answer, deterministic)) return deterministic;
      return answer;
    } catch {
      return deterministic;
    }
  }

  private isGroundedPhrase(answer: string, deterministic: string): boolean {
    if (answer.length === 0) return false;
    const expectedNumbers = new Set(
      deterministic.match(/\d+(?:\.\d+)?/g) ?? [],
    );
    const answerNumbers = answer.match(/\d+(?:\.\d+)?/g) ?? [];
    if (answerNumbers.some((number) => !expectedNumbers.has(number))) {
      return false;
    }

    const allowedWords = new Set([
      ...(deterministic.toLowerCase().match(/[\p{L}]+/gu) ?? []),
      'the',
      'is',
      'are',
      'after',
      'at',
      'with',
      'and',
      'has',
      'have',
      'fallen',
      'no',
      'yet',
      'of',
      'from',
      'in',
      'on',
      'by',
      'run',
      'rate',
      'score',
      'current',
      'top',
      'scorer',
      'wicket',
      'wickets',
      'overs',
      'over',
      'batting',
      'bowling',
      'most',
      'boundaries',
      'boundary',
      'four',
      'fours',
      'six',
      'sixes',
      'innings',
      'were',
      'was',
      'been',
    ]);
    const answerWords = answer.toLowerCase().match(/[\p{L}]+/gu) ?? [];
    return answerWords.every((word) => allowedWords.has(word));
  }
}
