"use client";

import { useQuery } from "@tanstack/react-query";
import { Crown, Medal, Trophy } from "lucide-react";
import { useEffect } from "react";
import { api } from "@/lib/api/client";
import { initials } from "@/lib/cricket";
import { useAuthStore } from "@/stores/auth.store";
import { useMatchStore } from "@/stores/match.store";

export function LeaderboardPanel({
  matchId,
  compact = false,
}: {
  matchId: string;
  compact?: boolean;
}) {
  const user = useAuthStore((state) => state.user);
  const stored = useMatchStore((state) => state.leaderboard);
  const setLeaderboard = useMatchStore((state) => state.setLeaderboard);
  const query = useQuery({
    queryKey: ["leaderboard", matchId],
    queryFn: () => api.leaderboard(matchId),
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (query.data) setLeaderboard(query.data);
  }, [query.data, setLeaderboard]);
  const entries = query.data ?? stored;
  const visible = compact ? entries.slice(0, 4) : entries;

  return (
    <section className={`panel leaderboard-panel ${compact ? "compact-panel" : ""}`}>
      <div className="panel-heading">
        <div><p className="eyebrow">FAN STANDINGS</p><h2>Leaderboard</h2></div>
        <span className="panel-icon cyan-icon"><Trophy aria-hidden="true" size={17} /></span>
      </div>
      {query.isError && !entries.length ? (
        <p className="muted-copy">Leaderboard is temporarily unavailable.</p>
      ) : entries.length === 0 ? (
        <div className="empty-inline"><Medal aria-hidden="true" size={17} /><span>Points appear here after an over is settled.</span></div>
      ) : (
        <ol className="leaderboard-list">
          {visible.map((entry) => (
            <li className={`leaderboard-row ${entry.userId === user?.id ? "current-user" : ""}`} key={entry.userId}>
              <span className={`rank rank-${entry.rank <= 3 ? entry.rank : "other"}`}>
                {entry.rank === 1 ? <Crown aria-label="Rank 1" size={15} /> : entry.rank}
              </span>
              <span className="avatar">{initials(entry.userName)}</span>
              <span className="leaderboard-name">
                <strong>{entry.userName}</strong>
                {entry.userId === user?.id && <small>YOU</small>}
              </span>
              <span className="leaderboard-points tabular"><strong>{entry.points}</strong><small>PTS</small></span>
            </li>
          ))}
        </ol>
      )}
      {compact && entries.length > 4 && <p className="muted-copy leaderboard-more">Top four shown · full board in Leaderboard</p>}
    </section>
  );
}
