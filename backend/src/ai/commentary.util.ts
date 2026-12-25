import type { Delivery } from "../database/schemas";

export function fallbackCommentaryText(
  delivery: Pick<
    Delivery,
    "runsOffBat" | "extras" | "totalRuns" | "legal" | "wicket"
  >,
): string {
  const { runsOffBat, extras, totalRuns, legal, wicket } = delivery;
  const extraTotal = extras.wide + extras.noball + extras.bye + extras.legbye;
  if (wicket) return `WICKET! ${wicket.kind} dismissal.`;
  if (runsOffBat === 6) return "SIX! Maximum.";
  if (runsOffBat === 4) return "FOUR! Boundary.";
  if (runsOffBat > 0) {
    return `${runsOffBat} run${runsOffBat > 1 ? "s" : ""} off the delivery.`;
  }
  if (extraTotal > 0) {
    return `Extra: ${extraTotal} run${extraTotal > 1 ? "s" : ""}.`;
  }
  if (legal && totalRuns === 0) return "Dot ball.";
  return "Delivery completed.";
}
