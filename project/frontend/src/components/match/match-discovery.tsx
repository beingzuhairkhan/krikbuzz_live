"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Radio } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api/client";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { useMatchStore } from "@/stores/match.store";
import { LoadingState, ErrorState } from "@/components/ui/feedback";
import { LiveScoreboard } from "./live-scoreboard";
import { TeamBadge } from "./team-badge";

function FeaturedMatch({ match }: { match: import("@/types/api").MatchSnapshot }) {
  useMatchSocket(match.publicId);
  const liveMatch = useMatchStore((state) => state.match);
  return <LiveScoreboard match={liveMatch?.publicId === match.publicId ? liveMatch : match} />;
}

export function MatchDiscovery() {
  const matches = useQuery({ queryKey: ["matches"], queryFn: api.matches });
  const ordered = [...(matches.data ?? [])].sort((a, b) => {
    if (a.status === b.status) return a.publicId.localeCompare(b.publicId);
    if (a.status === "live") return -1;
    if (b.status === "live") return 1;
    return a.status === "scheduled" ? -1 : 1;
  });
  const live = ordered.filter((match) => match.status === "live");
  const others = ordered.filter((match) => match.status !== "live");

  return (
    <div className="discovery-page">
      <section className="discovery-intro">
        <div>
          <p className="eyebrow lime-copy">THE GAME, IN REAL TIME</p>
          <h1>Every ball.<br /><span>Every moment.</span></h1>
          <p className="intro-copy">Live cricket, told as it happens. Scores, stories and the fans who make every over count.</p>
        </div>
        <div aria-hidden="true" className="stadium-art">
          <div className="stadium-light light-one" />
          <div className="stadium-light light-two" />
          <div className="art-pitch"><i /><i /><i /></div>
          <div className="art-ball" />
        </div>
      </section>

      <div className="section-heading">
        <div>
          <p className="eyebrow">ON THE FIELD</p>
          <h2>Matches <span className="heading-count">{ordered.length}</span></h2>
        </div>
        <Link className="text-link" href="/matches">View all <ArrowRight size={15} /></Link>
      </div>

      {matches.isPending ? (
        <LoadingState label="Finding live matches" />
      ) : matches.isError ? (
        <ErrorState
          message={matches.error instanceof Error ? matches.error.message : "The match service is unavailable."}
          onRetry={() => void matches.refetch()}
        />
      ) : ordered.length === 0 ? (
        <div className="empty-panel">
          <CalendarDays aria-hidden="true" size={22} />
          <strong>No matches available yet</strong>
          <p>When the backend publishes a match, it will appear here.</p>
        </div>
      ) : (
        <>
          {live[0] && <FeaturedMatch key={live[0].publicId} match={live[0]} />}
          {live.length > 0 && (
            <section aria-labelledby="live-heading">
              <div className="subsection-title"><Radio aria-hidden="true" size={14} /><h3 id="live-heading">Live now</h3></div>
              <div className="match-card-grid">
                {live.map((match, index) => (
                  <Link className={`match-card ${index === 0 ? "featured" : ""}`} href={`/match/${match.publicId}`} key={match.publicId}>
                    <div className="match-card-top">
                      <span className="live-tag"><i /> LIVE</span>
                      <span className="match-id">{match.publicId}</span>
                    </div>
                    <div className="match-card-teams">
                      <div className="match-team">
                        <TeamBadge team={match.teamA} />
                        <span>{match.teamA.name}</span>
                      </div>
                      <div className="match-team">
                        <TeamBadge team={match.teamB} tone="cyan" />
                        <span>{match.teamB.name}</span>
                      </div>
                    </div>
                    <div className="match-card-score">
                      <strong className="tabular">{match.runs}/{match.wickets}</strong>
                      <span>{match.overs} overs · RR {match.runRate.toFixed(2)}</span>
                    </div>
                    <div className="match-card-bottom">
                      <span>Innings {match.innings} · cycle {match.cycle}</span>
                      <ArrowRight aria-hidden="true" size={15} />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {others.length > 0 && (
            <section className="other-matches-section">
              <div className="subsection-title"><CalendarDays aria-hidden="true" size={14} /><h3>More matches</h3></div>
              <div className="match-card-grid">
                {others.map((match) => (
                  <Link className="match-card" href={`/match/${match.publicId}`} key={match.publicId}>
                    <div className="match-card-top"><span className={`status-tag ${match.status}`}>{match.status}</span><span className="match-id">{match.publicId}</span></div>
                    <div className="match-card-teams">
                      <div className="match-team"><TeamBadge team={match.teamA} /><span>{match.teamA.name}</span></div>
                      <div className="match-team"><TeamBadge team={match.teamB} tone="cyan" /><span>{match.teamB.name}</span></div>
                    </div>
                    <div className="match-card-score"><strong className="tabular">{match.runs}/{match.wickets}</strong><span>Innings {match.innings} · {match.overs} overs</span></div>
                    <div className="match-card-bottom"><span>Cycle {match.cycle} · RR {match.runRate.toFixed(2)}</span><ArrowRight aria-hidden="true" size={15} /></div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <p className="data-note"><span className="data-dot" /> Scores and fixtures are supplied by the live match service.</p>
    </div>
  );
}
