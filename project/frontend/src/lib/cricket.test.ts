import { describe, expect, it } from "vitest";
import { deliveryLabel, formatLegalOvers } from "@/lib/cricket";
import type { Delivery } from "@/types/api";

const base: Delivery = {
  matchId: "demo",
  seq: 1,
  cycle: 1,
  innings: 1,
  over: 1,
  ballInOver: 1,
  batterId: "a1",
  bowlerId: "b1",
  runsOffBat: 0,
  extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
  totalRuns: 0,
  legal: true,
  wicket: null,
  scoreAfterDelivery: null,
};

describe("cricket display helpers", () => {
  it("formats overs using legal-ball notation, not decimal arithmetic", () => {
    expect(formatLegalOvers(98)).toBe("16.2");
    expect(formatLegalOvers(0)).toBe("0.0");
  });

  it("labels wickets and extras from the stored delivery", () => {
    expect(deliveryLabel({ ...base, wicket: { playerOut: "a1", kind: "bowled" } })).toBe("W");
    expect(deliveryLabel({ ...base, extras: { ...base.extras, wide: 1 }, totalRuns: 1, legal: false })).toBe("WD");
    expect(deliveryLabel({ ...base, extras: { ...base.extras, bye: 2 }, totalRuns: 2 })).toBe("B2");
  });
});
