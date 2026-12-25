import type { Delivery } from "@/types/api";

export function formatLegalOvers(legalBalls: number): string {
  const safeBalls = Number.isFinite(legalBalls) ? Math.max(0, legalBalls) : 0;
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function deliveryLabel(delivery: Delivery): string {
  if (delivery.wicket) return "W";
  if (delivery.extras.wide > 0) return `WD${delivery.extras.wide > 1 ? `+${delivery.extras.wide - 1}` : ""}`;
  if (delivery.extras.noball > 0) return `NB${delivery.totalRuns > 1 ? `+${delivery.totalRuns - 1}` : ""}`;
  if (delivery.extras.bye > 0) return `B${delivery.extras.bye}`;
  if (delivery.extras.legbye > 0) return `LB${delivery.extras.legbye}`;
  return String(delivery.runsOffBat);
}

export function deliveryDescription(delivery: Delivery): string {
  if (delivery.wicket) return `${delivery.wicket.playerOut} out, ${delivery.wicket.kind}.`;
  if (delivery.extras.wide > 0) return `Wide ball, ${delivery.totalRuns} extra run${delivery.totalRuns === 1 ? "" : "s"}.`;
  if (delivery.extras.noball > 0) return `No-ball, ${delivery.totalRuns} run${delivery.totalRuns === 1 ? "" : "s"} from the delivery.`;
  if (delivery.extras.bye > 0) return `${delivery.extras.bye} bye${delivery.extras.bye === 1 ? "" : "s"}.`;
  if (delivery.extras.legbye > 0) return `${delivery.extras.legbye} leg-bye${delivery.extras.legbye === 1 ? "" : "s"}.`;
  if (delivery.runsOffBat === 0) return "No run.";
  return `${delivery.runsOffBat} run${delivery.runsOffBat === 1 ? "" : "s"} from the bat.`;
}

export function overRuns(deliveries: Delivery[]): number {
  return deliveries.reduce((sum, delivery) => sum + delivery.totalRuns, 0);
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
