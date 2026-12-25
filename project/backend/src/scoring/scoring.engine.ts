/**
 * Deterministic cricket scoring engine — pure functions only.
 *
 * Simplified rules (documented in README):
 * - Six legal deliveries per over. Wides / no-balls are not legal.
 * - Byes and leg-byes are legal deliveries; runs come from extras.
 * - A wide adds 1 extra run; a no-ball adds 1 extra run plus runs off bat.
 * - Byes/leg-byes: legal delivery, batter does not score off the bat.
 * - Dismissals: bowled, caught, run out, lbw, stumped, hit wicket.
 * - Run out can happen on any delivery; stumping can also occur on a wide.
 * - Strike rotates: end of over; on odd runs (including byes) during over.
 * - An innings ends at 10 wickets or when overLimit is reached (two
 *   innings per cycle, with a 20-over limit).
 * - Overs display: completed overs + remaining legal balls (e.g. 5.1).
 * - Run rate = totalRuns * 6 / legalBalls (0 when legalBalls = 0).
 */

export const RUN_MODES = [0, 1, 2, 3, 4, 6] as const;
export const EXTRA_KINDS = ['wide', 'noball', 'bye', 'legbye'] as const;
export const DISMISSALS = [
  'bowled',
  'caught',
  'lbw',
  'runout',
  'stumped',
  'hitwicket',
] as const;
export type DismissalKind = (typeof DISMISSALS)[number];
export type ExtraKind = (typeof EXTRA_KINDS)[number];

export interface Extras {
  wide: number;
  noball: number;
  bye: number;
  legbye: number;
}

export interface DeliveryInput {
  runsOffBat: number;
  extra: ExtraKind | null;
  extraRuns: number;
  legal: boolean;
  wicket: { playerOut: string; kind: DismissalKind } | null;
}

export interface ScoreState {
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: Extras;
  striker: string;
  nonStriker: string;
  batterScores: Record<string, { runs: number; balls: number; fours: number; sixes: number }>;
  bowlerScores: Record<string, { runs: number; wickets: number; balls: number }>;
  currentOver: number; // 1-based over currently in progress
  lastSeq: number;
}

export interface ApplyResult {
  nextState: ScoreState;
  delivery: {
    legal: boolean;
    totalRuns: number;
    overCompleted: boolean;
    inningsEnded: boolean;
    wicket: { playerOut: string; kind: DismissalKind } | null;
  };
}

export function zeroExtras(): Extras {
  return { wide: 0, noball: 0, bye: 0, legbye: 0 };
}

export function oversFromBalls(legalBalls: number): number {
  return Math.floor(legalBalls / 6) + (legalBalls % 6) / 10;
}

export function runRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((totalRuns * 6) / legalBalls).toFixed(2));
}

export function emptyScoreState(
  striker: string,
  nonStriker: string,
  currentOver: number,
): ScoreState {
  return {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: zeroExtras(),
    striker,
    nonStriker,
    batterScores: {
      [striker]: { runs: 0, balls: 0, fours: 0, sixes: 0 },
      [nonStriker]: { runs: 0, balls: 0, fours: 0, sixes: 0 },
    },
    bowlerScores: {},
    currentOver,
    lastSeq: 0,
  };
}

/** Validates that a delivery is physically consistent; throws otherwise. */
export function validateDelivery(d: DeliveryInput): void {
  if (
    !Number.isInteger(d.runsOffBat) ||
    d.runsOffBat < 0 ||
    d.runsOffBat > 6 ||
    d.runsOffBat === 5
  ) {
    throw new Error('Invalid runs off bat');
  }
  if (
    typeof d.legal !== 'boolean' ||
    !Number.isInteger(d.extraRuns) ||
    d.extraRuns < 0
  ) {
    throw new Error('Invalid delivery legality or extra runs');
  }
  if (d.extra !== null && !EXTRA_KINDS.includes(d.extra)) {
    throw new Error('Invalid extra kind');
  }
  if (d.extra === null && (!d.legal || d.extraRuns !== 0)) {
    throw new Error('Illegal delivery or extra runs without an extra kind');
  }
  if (d.extra === 'wide') {
    if (d.legal || d.runsOffBat !== 0 || d.extraRuns !== 1) {
      throw new Error('Invalid wide delivery');
    }
  } else if (d.extra === 'noball') {
    if (d.legal || d.extraRuns !== 1) {
      throw new Error('Invalid no-ball delivery');
    }
  } else if (d.extra === 'bye' || d.extra === 'legbye') {
    if (!d.legal || d.runsOffBat !== 0 || d.extraRuns === 0) {
      throw new Error('Invalid bye or leg-bye delivery');
    }
  }
  if (d.wicket) {
    if (
      !d.wicket.playerOut ||
      typeof d.wicket.playerOut !== 'string' ||
      !DISMISSALS.includes(d.wicket.kind)
    ) {
      throw new Error('Invalid dismissal');
    }
    if (
      d.wicket.kind !== 'runout' &&
      d.wicket.kind !== 'stumped' &&
      !d.legal
    ) {
      throw new Error('Dismissal is not valid on an illegal delivery');
    }
    if (
      (d.wicket.kind === 'bowled' ||
        d.wicket.kind === 'caught' ||
        d.wicket.kind === 'lbw' ||
        d.wicket.kind === 'hitwicket') &&
      d.runsOffBat !== 0
    ) {
      throw new Error('Dismissal cannot score runs off the bat');
    }
    if (d.wicket.kind === 'stumped' && d.runsOffBat !== 0) {
      throw new Error('Stumping cannot score runs off the bat');
    }
    if (
      (d.extra === 'bye' || d.extra === 'legbye') &&
      d.wicket.kind !== 'runout'
    ) {
      throw new Error('Only run out is valid with byes or leg-byes');
    }
    if (d.extra === 'noball' && d.wicket.kind !== 'runout') {
      throw new Error('Only run out is valid on a no-ball');
    }
    if (
      d.extra === 'wide' &&
      d.wicket.kind !== 'runout' &&
      d.wicket.kind !== 'stumped'
    ) {
      throw new Error('Only run out or stumping is valid on a wide');
    }
  }
}

/** Applies a delivery to score state, producing next state. Pure. */
export function applyDelivery(
  state: ScoreState,
  input: DeliveryInput,
  batterId: string,
  bowlerId: string,
): ApplyResult {
  validateDelivery(input);
  if (
    input.wicket &&
    input.wicket.playerOut !== state.striker &&
    input.wicket.playerOut !== state.nonStriker
  ) {
    throw new Error('Dismissed player is not currently at the crease');
  }
  const s: ScoreState = JSON.parse(JSON.stringify(state));
  let totalRuns = 0;
  const batterFacedBall = input.legal || input.extra === 'noball';

  if (input.runsOffBat > 0) {
    totalRuns += input.runsOffBat;
    const bs = s.batterScores[batterId] ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    bs.runs += input.runsOffBat;
    if (batterFacedBall) bs.balls += 1;
    if (input.runsOffBat === 4) bs.fours += 1;
    if (input.runsOffBat === 6) bs.sixes += 1;
    s.batterScores[batterId] = bs;
  }
  if (batterFacedBall) {
    const bs = s.batterScores[batterId] ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    if (!s.batterScores[batterId]) s.batterScores[batterId] = bs;
    if (input.runsOffBat === 0) {
      // dot ball counts a faced ball too
      bs.balls += 1;
    }
  }
  if (input.extra) {
    const extraRuns =
      input.extra === 'wide' || input.extra === 'noball' ? 1 : input.extraRuns;
    s.extras[input.extra] += extraRuns;
    totalRuns += extraRuns;
  }

  const bw = s.bowlerScores[bowlerId] ?? { runs: 0, wickets: 0, balls: 0 };
  if (!s.bowlerScores[bowlerId]) s.bowlerScores[bowlerId] = bw;
  bw.runs +=
    input.extra === 'bye' || input.extra === 'legbye'
      ? input.runsOffBat
      : totalRuns;
  if (input.legal) bw.balls += 1;
  if (input.wicket && ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'].includes(input.wicket.kind)) {
    bw.wickets += 1;
  }

  if (input.wicket) {
    s.wickets += 1;
  }

  const previouslyLegal = s.legalBalls;
  if (input.legal) s.legalBalls += 1;
  s.runs += totalRuns;

  // Strike rotation on odd runs (off bat, or byes/leg-byes run by batters)
  const rotationRuns =
    input.extra === 'bye' || input.extra === 'legbye'
      ? input.extraRuns
      : input.runsOffBat;
  if (rotationRuns % 2 === 1 && !input.wicket) {
    const tmp = s.striker;
    s.striker = s.nonStriker;
    s.nonStriker = tmp;
  }

  const overCompleted = input.legal && (previouslyLegal + 1) % 6 === 0;
  if (overCompleted) {
    const tmp = s.striker;
    s.striker = s.nonStriker;
    s.nonStriker = tmp;
    s.currentOver = s.currentOver + 1;
  }

  // Wicket replacement
  if (input.wicket) {
    const outId = input.wicket.playerOut;
    if (s.striker === outId) {
      s.striker = 'next-batter'; // caller substitutes from roster
    } else if (s.nonStriker === outId) {
      s.nonStriker = 'next-batter';
    }
  }

  return {
    nextState: s,
    delivery: {
      legal: input.legal,
      totalRuns,
      overCompleted,
      inningsEnded: false, // caller decides using overLimit / wickets
      wicket: input.wicket,
    },
  };
}

/** Determines if the innings has completed given state and over limit. */
export function isInningsComplete(
  state: ScoreState,
  overLimit: number,
): boolean {
  return state.wickets >= 10 || state.currentOver > overLimit;
}
