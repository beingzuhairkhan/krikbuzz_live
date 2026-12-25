import { beforeEach, describe, expect, it } from "vitest";
import { useMatchStore } from "@/stores/match.store";
import type { Delivery, MatchSnapshot } from "@/types/api";

const match: MatchSnapshot = {
  publicId: "demo",
  teamA: { name: "Coastal Chargers", short: "CCH" },
  teamB: { name: "Highland Hawks", short: "HHK" },
  status: "live",
  cycle: 1,
  innings: 1,
  over: 0,
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  overs: 0,
  extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
  runRate: 0,
  currentBatters: null,
  currentBowler: null,
  lastSeq: 0,
};

function ball(seq: number): Delivery {
  return {
    matchId: "demo",
    seq,
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: seq,
    batterId: "batter-1",
    bowlerId: "bowler-1",
    runsOffBat: 1,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    totalRuns: 1,
    legal: true,
    wicket: null,
    scoreAfterDelivery: { runs: seq, wickets: 0, legalBalls: seq },
  };
}

describe("ordered match event store", () => {
  beforeEach(() => {
    useMatchStore.getState().reset("demo");
    useMatchStore.getState().setMatch(match);
  });

  it("buffers out-of-order balls, drains in sequence, and deduplicates replay overlap", () => {
    const store = useMatchStore.getState();
    expect(store.receiveDelivery(ball(2))).toBe("buffered");
    expect(useMatchStore.getState().cursor).toBe(0);

    expect(useMatchStore.getState().receiveDelivery(ball(1))).toBe("applied");
    const current = useMatchStore.getState();
    expect(current.cursor).toBe(2);
    expect(current.deliveries.map((delivery) => delivery.seq)).toEqual([1, 2]);
    expect(current.match?.runs).toBe(2);
    expect(current.receiveDelivery(ball(1))).toBe("duplicate");
    expect(useMatchStore.getState().deliveries).toHaveLength(2);
  });

  it("does not let a delayed prior-innings ball overwrite the new scoreboard", () => {
    const currentMatch = { ...match, cycle: 2, innings: 1, runs: 0 };
    useMatchStore.getState().setMatch(currentMatch);
    const priorInningsBall = {
      ...ball(1),
      cycle: 1,
      innings: 2,
      scoreAfterDelivery: { runs: 42, wickets: 3, legalBalls: 30 },
    };

    useMatchStore.getState().receiveDelivery(priorInningsBall);

    expect(useMatchStore.getState().match).toMatchObject({
      cycle: 2,
      innings: 1,
      runs: 0,
    });
  });
});
