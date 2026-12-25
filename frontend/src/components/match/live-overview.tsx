import { CommentaryTimeline } from "./commentary-timeline";
import { InningsSummaryPanel } from "./innings-summary-panel";

export function LiveOverview({ matchId }: { matchId: string }) {
  return (
    <div className="overview-stack">
      <CommentaryTimeline matchId={matchId} />
      <InningsSummaryPanel matchId={matchId} />
    </div>
  );
}
