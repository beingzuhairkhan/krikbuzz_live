export type MatchStatus = "live" | "completed" | "scheduled" | string;

export interface Team {
  name: string;
  short: string;
}

export interface Extras {
  wide: number;
  noball: number;
  bye: number;
  legbye: number;
}

export interface MatchSnapshot {
  publicId: string;
  teamA: Team;
  teamB: Team;
  status: MatchStatus;
  cycle: number;
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: number;
  extras: Extras;
  runRate: number;
  currentBatters: { striker: string; nonStriker: string } | null;
  currentBowler: string | null;
  lastSeq: number;
}

export interface Delivery {
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  batterId: string;
  bowlerId: string;
  runsOffBat: number;
  extras: Extras;
  totalRuns: number;
  legal: boolean;
  wicket: { playerOut: string; kind: string } | null;
  scoreAfterDelivery: Record<string, unknown> | null;
  commitTs?: number;
}

export interface BallEvent {
  type: "ball";
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  commitTs?: number;
  ball: Omit<Delivery, "matchId" | "cycle" | "innings" | "scoreAfterDelivery">;
  score: Record<string, unknown> | null;
}

export interface Commentary {
  _id?: string;
  matchId: string;
  seq: number;
  cycle: number;
  text: string;
  source: "ai" | "fallback" | string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  points: number;
  correctBuckets: number;
}

export interface ChatMessage {
  _id?: string;
  id?: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatPage {
  messages: ChatMessage[];
  nextCursor: string | null;
}

export interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: number;
  highlights: Array<{ title: string; detail: string }>;
  source: "ai" | "fallback" | string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface ScorecardResponse {
  publicId: string;
  cycle: number;
  innings: number;
  teamA: Team;
  teamB: Team;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: number;
  extras: Extras;
  runRate: number;
  scoreSnapshot: Record<string, unknown> | null;
}

export type ConnectionStatus =
  | "connecting"
  | "catching-up"
  | "live"
  | "reconnecting"
  | "offline";
