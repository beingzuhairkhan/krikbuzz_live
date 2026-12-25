"use client";

import { create } from "zustand";
import type {
  ChatMessage,
  Commentary,
  ConnectionStatus,
  Delivery,
  LeaderboardEntry,
  MatchSnapshot,
} from "@/types/api";

export type OrderedBallResult = "applied" | "buffered" | "duplicate" | "invalid";

export interface MatchLoadError {
  status: number;
  message: string;
}

interface MatchState {
  matchId: string | null;
  match: MatchSnapshot | null;
  loadError: MatchLoadError | null;
  deliveries: Delivery[];
  cursor: number;
  buffered: Map<number, Delivery>;
  connection: ConnectionStatus;
  commentary: Commentary[];
  chat: ChatMessage[];
  leaderboard: LeaderboardEntry[];
  setMatch: (match: MatchSnapshot) => void;
  setLoadError: (error: MatchLoadError | null) => void;
  reset: (matchId: string) => void;
  seedDeliveries: (deliveries: Delivery[]) => void;
  receiveDelivery: (delivery: Delivery) => OrderedBallResult;
  setConnection: (connection: ConnectionStatus) => void;
  setCommentary: (items: Commentary[]) => void;
  upsertCommentary: (item: Commentary) => void;
  setChat: (items: ChatMessage[]) => void;
  upsertChat: (item: ChatMessage) => void;
  removeChat: (id: string) => void;
  setLeaderboard: (items: LeaderboardEntry[]) => void;
}

function updateSnapshot(match: MatchSnapshot | null, delivery: Delivery): MatchSnapshot | null {
  if (!match) return match;
  const isOlderInnings =
    delivery.cycle < match.cycle ||
    (delivery.cycle === match.cycle && delivery.innings < match.innings);
  if (isOlderInnings) {
    return { ...match, lastSeq: Math.max(match.lastSeq, delivery.seq) };
  }
  const score = delivery.scoreAfterDelivery;
  if (!score) return { ...match, lastSeq: Math.max(match.lastSeq, delivery.seq) };
  const runs = typeof score.runs === "number" ? score.runs : match.runs;
  const wickets = typeof score.wickets === "number" ? score.wickets : match.wickets;
  const legalBalls = typeof score.legalBalls === "number" ? score.legalBalls : match.legalBalls;
  const overs = Math.floor(legalBalls / 6) + (legalBalls % 6) / 10;
  return {
    ...match,
    cycle: delivery.cycle,
    innings: delivery.innings,
    runs,
    wickets,
    legalBalls,
    overs,
    runRate: legalBalls > 0 ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0,
    extras:
      score.extras && typeof score.extras === "object"
        ? (score.extras as MatchSnapshot["extras"])
        : match.extras,
    currentBatters:
      score.currentBatters && typeof score.currentBatters === "object"
        ? (score.currentBatters as MatchSnapshot["currentBatters"])
        : match.currentBatters,
    currentBowler:
      typeof score.currentBowler === "string" ? score.currentBowler : match.currentBowler,
    over: typeof score.over === "number" ? score.over : match.over,
    status: typeof score.status === "string" ? score.status : match.status,
    lastSeq: Math.max(match.lastSeq, delivery.seq),
  };
}

function addUniqueDelivery(items: Delivery[], incoming: Delivery): Delivery[] {
  if (items.some((item) => item.matchId === incoming.matchId && item.seq === incoming.seq)) {
    return items;
  }
  return [...items, incoming].sort((a, b) => a.seq - b.seq);
}

function chatKey(message: ChatMessage): string {
  return message.id ?? message._id ?? `${message.matchId}:${message.userId}:${message.createdAt}:${message.text}`;
}

export const useMatchStore = create<MatchState>((set, get) => ({
  matchId: null,
  match: null,
  loadError: null,
  deliveries: [],
  cursor: 0,
  buffered: new Map(),
  connection: "offline",
  commentary: [],
  chat: [],
  leaderboard: [],
  setMatch: (match) => set({ match }),
  setLoadError: (loadError) => set({ loadError }),
  reset: (matchId) =>
    set({
      matchId,
      match: null,
      loadError: null,
      deliveries: [],
      cursor: 0,
      buffered: new Map(),
      connection: "connecting",
      commentary: [],
      chat: [],
      leaderboard: [],
    }),
  seedDeliveries: (deliveries) => {
    const sorted = [...deliveries].sort((a, b) => a.seq - b.seq);
    let cursor = 0;
    const accepted: Delivery[] = [];
    const buffered = new Map<number, Delivery>();
    for (const delivery of sorted) {
      if (delivery.seq <= cursor) continue;
      if (delivery.seq === cursor + 1) {
        accepted.push(delivery);
        cursor = delivery.seq;
      } else {
        buffered.set(delivery.seq, delivery);
      }
    }
    while (buffered.has(cursor + 1)) {
      const next = buffered.get(cursor + 1);
      if (!next) break;
      accepted.push(next);
      buffered.delete(next.seq);
      cursor = next.seq;
    }
    set({ deliveries: accepted, cursor, buffered });
    for (const delivery of accepted) {
      set((state) => ({ match: updateSnapshot(state.match, delivery) }));
    }
  },
  receiveDelivery: (delivery) => {
    const state = get();
    if (
      !Number.isInteger(delivery.seq) ||
      delivery.seq < 1 ||
      !delivery.matchId ||
      !Number.isInteger(delivery.over)
    ) {
      return "invalid";
    }
    if (delivery.seq <= state.cursor || state.buffered.has(delivery.seq)) return "duplicate";
    if (delivery.seq > state.cursor + 1) {
      if (state.buffered.size >= 500) return "invalid";
      const buffered = new Map(state.buffered);
      buffered.set(delivery.seq, delivery);
      set({ buffered });
      return "buffered";
    }

    const accepted = [delivery];
    let nextSeq = delivery.seq + 1;
    const buffered = new Map(state.buffered);
    while (buffered.has(nextSeq)) {
      const next = buffered.get(nextSeq);
      if (next) accepted.push(next);
      buffered.delete(nextSeq);
      nextSeq += 1;
    }
    set((current) => {
      let match = current.match;
      let deliveries = current.deliveries;
      for (const ball of accepted) {
        deliveries = addUniqueDelivery(deliveries, ball);
        match = updateSnapshot(match, ball);
      }
      return {
        match,
        deliveries,
        cursor: accepted[accepted.length - 1].seq,
        buffered,
      };
    });
    return "applied";
  },
  setConnection: (connection) => set({ connection }),
  setCommentary: (commentary) =>
    set((state) => {
      const byBall = new Map(
        [...state.commentary, ...commentary].map((item) => [`${item.matchId}:${item.seq}`, item]),
      );
      return { commentary: [...byBall.values()].sort((a, b) => b.seq - a.seq) };
    }),
  upsertCommentary: (item) =>
    set((state) => ({
      commentary: [
        item,
        ...state.commentary.filter(
          (existing) => !(existing.matchId === item.matchId && existing.seq === item.seq),
        ),
      ].sort((a, b) => b.seq - a.seq),
    })),
  setChat: (chat) =>
    set((state) => {
      const messages = new Map([...state.chat, ...chat].map((item) => [chatKey(item), item]));
      return {
        chat: [...messages.values()].sort(
          (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
        ),
      };
    }),
  upsertChat: (item) =>
    set((state) => {
      const id = chatKey(item);
      if (state.chat.some((message) => chatKey(message) === id)) {
        return { chat: state.chat };
      }
      return { chat: [...state.chat, item].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)) };
    }),
  removeChat: (id) =>
    set((state) => ({ chat: state.chat.filter((item) => item.id !== id && item._id !== id) })),
  setLeaderboard: (leaderboard) => set({ leaderboard }),
}));
