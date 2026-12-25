import {
  rollDelivery,
  seededRandom,
} from "../../src/simulator/simulator.service";

describe("simulator delivery outcomes", () => {
  it("mixes sequential delivery seeds instead of producing only dot balls", () => {
    const outcomes = new Map<string, number>();
    for (let seq = 1; seq <= 10_000; seq += 1) {
      const delivery = rollDelivery(seededRandom(1 + seq), "batter");
      const outcome = delivery.wicket
        ? "wicket"
        : (delivery.extra ?? String(delivery.runsOffBat));
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
    }

    expect((outcomes.get("0") ?? 0) / 10_000).toBeGreaterThan(0.25);
    expect((outcomes.get("0") ?? 0) / 10_000).toBeLessThan(0.39);
    for (const outcome of [
      "1",
      "2",
      "3",
      "4",
      "6",
      "wide",
      "noball",
      "bye",
      "legbye",
      "wicket",
    ]) {
      expect(outcomes.get(outcome) ?? 0).toBeGreaterThan(0);
    }
    expect((outcomes.get("wicket") ?? 0) / 10_000).toBeGreaterThan(0.02);
    expect((outcomes.get("wicket") ?? 0) / 10_000).toBeLessThan(0.08);
  });
});
