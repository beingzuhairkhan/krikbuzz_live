import { CommentaryTimeline } from "./commentary-timeline";
import { InningsSummaryPanel } from "./innings-summary-panel";
import { MatchNotFoundState } from "./match-not-found-state";
import { useMatchStore } from "@/stores/match.store";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api/client";

export function LiveOverview({ matchId }: { matchId: string }) {
  const setMatch = useMatchStore((state) => state.setMatch);
  const match = useMatchStore((state) => state.match);
  const reset = useMatchStore((state) => state.reset);
  useEffect(() => {
    reset(matchId);
  }, [matchId, reset]);
  const query = useQuery({
    queryKey: ["match", matchId],
    queryFn: ({ signal }) => api.match(matchId, signal),
    retry: false,
    staleTime: 3_000,
  });
  useEffect(() => {
    if (query.data) setMatch(query.data);
  }, [query.data, setMatch]);
  if (
    query.isError &&
    query.error instanceof ApiError &&
    (query.error.status === 404 || query.error.status === 0)
  )
    return <MatchNotFoundState />;
  if (query.isPending && !match)
    return (
      <div className="empty-inline" role="status">
        Loading live match…
      </div>
    );
  if (query.isError && !match) return <MatchNotFoundState />;
  return (
    <div className="overview-stack">
      <CommentaryTimeline matchId={matchId} />
      <InningsSummaryPanel matchId={matchId} />
    </div>
  );
}
