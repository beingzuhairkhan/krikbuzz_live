"use client";

import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/api/client";
import { ErrorState, LoadingState } from "@/components/ui/feedback";

export function InningsSummaryPanel({ matchId }: { matchId: string }) {
  const query = useQuery({
    queryKey: ["innings-summary", matchId],
    queryFn: () => api.inningsSummary(matchId),
  });
  if (query.isPending)
    return <LoadingState label="Loading completed innings summaries" />;
  if (query.isError) {
    return (
      <ErrorState
        message="Completed innings summaries are unavailable."
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data?.length) {
    return (
      <div className="empty-inline">No completed innings summaries yet.</div>
    );
  }

  return (
    <section className="panel innings-summary-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">THE INNINGS SO FAR</p>
          <h2>Three moments</h2>
        </div>
        <span className="panel-icon lime-icon">
          <Sparkles aria-hidden="true" size={17} />
        </span>
      </div>
      {query.data.slice(0, 1).map((summary) => (
        <div
          className="summary-cycle"
          key={`${summary.cycle}-${summary.innings}`}
        >
          <p className="summary-context">
            Cycle {summary.cycle} · innings {summary.innings} ·{" "}
            {summary.source === "ai" ? "AI grounded" : "factual fallback"}
          </p>
          <ol className="highlight-list">
            {summary.highlights.map((highlight, index) => (
              <li key={`${summary.cycle}-${summary.innings}-${index}`}>
                <span className="highlight-index">0{index + 1}</span>
                <div>
                  <strong>{highlight.title}</strong>
                  <p>{highlight.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}
