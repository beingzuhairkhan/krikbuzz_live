"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect } from "react";
import { ApiError, api } from "@/lib/api/client";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { useMatchStore } from "@/stores/match.store";
import { ErrorState, MatchSkeleton } from "@/components/ui/feedback";
import { AskPanel } from "./ask-panel";
import { LeaderboardPanel } from "./leaderboard-panel";
import { LiveScoreboard } from "./live-scoreboard";
import { PredictionPanel } from "./prediction-panel";

const tabs = [
  { label: "Live", suffix: "" },
  { label: "Scorecard", suffix: "/scorecard" },
  { label: "Predictions", suffix: "/predictions" },
  { label: "Chat", suffix: "/chat" },
  { label: "Ask", suffix: "/ask" },
  { label: "Leaderboard", suffix: "/leaderboard" },
];

export function MatchShell({ matchId, children }: { matchId: string; children: ReactNode }) {
  useMatchSocket(matchId);
  const pathname = usePathname();
  const match = useMatchStore((state) => state.match);
  const activeMatchId = useMatchStore((state) => state.matchId);
  const connection = useMatchStore((state) => state.connection);
  const loadError = useMatchStore((state) => state.loadError);
  const setLoadError = useMatchStore((state) => state.setLoadError);
  const query = useQuery({
    queryKey: ["match", matchId],
    queryFn: async () => {
      try {
        const result = await api.match(matchId);
        setLoadError(null);
        return result;
      } catch (error) {
        setLoadError(
          error instanceof ApiError
            ? { status: error.status, message: error.message }
            : {
                status: 0,
                message:
                  error instanceof Error ? error.message : "Unable to load this match.",
              },
        );
        throw error;
      }
    },
  });
  const snapshot = match?.publicId === matchId ? match : query.data;
  useEffect(() => {
    document.title = snapshot
      ? `${snapshot.teamA.short} ${snapshot.runs}/${snapshot.wickets} vs ${snapshot.teamB.short} | Krikbuzz Live`
      : "Krikbuzz Live";
  }, [snapshot?.teamA.short, snapshot?.teamB.short, snapshot?.runs, snapshot?.wickets]);

  if (
    (!snapshot || snapshot.publicId !== matchId) &&
    (
      query.isError ||
      loadError ||
      (activeMatchId === matchId && connection === "offline") ||
      !query.isPending
    )
  ) {
    return (
      <main className="match-page">
        <div className="breadcrumb"><Link href="/matches"><ArrowLeft size={14} /> Matches</Link><ChevronRight size={13} /> {matchId}</div>
        <ErrorState
          title={
            (query.error instanceof Error &&
              "status" in query.error &&
              query.error.status === 404) ||
            loadError?.status === 404
              ? "Match not found"
              : "Match unavailable"
          }
          message={
            query.error instanceof Error
              ? query.error.message
              : loadError?.message ?? "The backend did not return this match."
          }
          onRetry={() => void query.refetch()}
        />
        <Link className="text-link" href="/">Return home</Link>
      </main>
    );
  }
  if (!snapshot || snapshot.publicId !== matchId) {
    return <main className="match-page"><div className="breadcrumb"><Link href="/matches"><ArrowLeft size={14} /> Matches</Link><ChevronRight size={13} /> {matchId}</div><MatchSkeleton /></main>;
  }

  return (
    <main className="match-page">
      <div className="breadcrumb"><Link href="/matches"><ArrowLeft size={14} /> Matches</Link><ChevronRight size={13} /><span>{snapshot.teamA.short} vs {snapshot.teamB.short}</span></div>
      <LiveScoreboard match={snapshot} />
      <nav aria-label="Match sections" className="match-tabs">
        {tabs.map((tab) => {
          const href = `/match/${matchId}${tab.suffix}`;
          const active = tab.suffix
            ? pathname === href || pathname.startsWith(`${href}/`)
            : pathname === `/match/${matchId}`;
          return <Link aria-current={active ? "page" : undefined} className={active ? "active" : ""} href={href} key={tab.label}>{tab.label}</Link>;
        })}
      </nav>
      <div className="match-content-grid">
        <section className="match-primary-content">{children}</section>
        <aside aria-label="Match fan tools" className="match-rail">
          <PredictionPanel compact matchId={matchId} />
          <LeaderboardPanel compact matchId={matchId} />
          <AskPanel compact matchId={matchId} />
          <div className="rail-footnote"><span className="data-dot" /> Powered by verified match events</div>
        </aside>
      </div>
    </main>
  );
}
