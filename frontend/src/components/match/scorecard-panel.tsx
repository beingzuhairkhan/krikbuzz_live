"use client";

import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CircleHelp } from "lucide-react";
import { api } from "@/lib/api/client";
import { formatLegalOvers } from "@/lib/cricket";
import { useMatchStore } from "@/stores/match.store";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import type { Delivery } from "@/types/api";

const RunsChart = dynamic(() => import("@/components/charts/runs-chart"), {
  ssr: false,
  loading: () => <div className="chart-empty">Loading chart…</div>,
});

interface BatterStat {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

interface BowlerStat {
  runs: number;
  wickets: number;
  balls: number;
}

interface SnapshotStats {
  batterScores?: Record<string, BatterStat>;
  bowlerScores?: Record<string, BowlerStat>;
}

function isBatterStat(value: unknown): value is BatterStat {
  if (typeof value !== "object" || value === null) return false;
  const stat = value as Record<string, unknown>;
  return ["runs", "balls", "fours", "sixes"].every((key) => typeof stat[key] === "number");
}

function isBowlerStat(value: unknown): value is BowlerStat {
  if (typeof value !== "object" || value === null) return false;
  const stat = value as Record<string, unknown>;
  return ["runs", "wickets", "balls"].every((key) => typeof stat[key] === "number");
}

export function ScorecardPanel({ matchId }: { matchId: string }) {
  const match = useMatchStore((state) => state.match);
  const deliveries = useMatchStore((state) => state.deliveries);
  const query = useQuery({
    queryKey: ["scorecard", matchId],
    queryFn: () => api.scorecard(matchId),
  });

  if (query.isPending) return <LoadingState label="Loading the official scorecard" />;
  if (query.isError) {
    return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  }

  const stats = (query.data.scoreSnapshot ?? {}) as SnapshotStats;
  const batters = Object.entries(stats.batterScores ?? {}).filter((entry): entry is [string, BatterStat] => isBatterStat(entry[1]));
  const bowlers = Object.entries(stats.bowlerScores ?? {}).filter((entry): entry is [string, BowlerStat] => isBowlerStat(entry[1]));
  const currentInningsDeliveries = deliveries.filter(
    (delivery) => delivery.cycle === query.data.cycle && delivery.innings === query.data.innings,
  );

  return (
    <div className="scorecard-page">
      <section className="scorecard-summary panel">
        <div>
          <p className="eyebrow">OFFICIAL SCORECARD · INNINGS {query.data.innings}</p>
          <h2 className="tabular">{query.data.runs}/{query.data.wickets}</h2>
          <span>Cycle {query.data.cycle} · innings {query.data.innings} · {query.data.overs} overs</span>
        </div>
        <div className="scorecard-summary-stats">
          <div><small>RUN RATE</small><strong className="tabular">{query.data.runRate.toFixed(2)}</strong></div>
          <div><small>LEGAL BALLS</small><strong className="tabular">{query.data.legalBalls}</strong></div>
          <div><small>EXTRAS</small><strong className="tabular">{Object.values(query.data.extras).reduce((sum, value) => sum + value, 0)}</strong></div>
        </div>
      </section>

      <section className="panel stats-panel">
        <div className="panel-heading"><div><p className="eyebrow">BATTERS</p><h2>Batting</h2></div></div>
        {batters.length === 0 ? (
          <div className="empty-inline"><CircleHelp aria-hidden="true" size={16} /> Batter-level figures are not available in this score snapshot.</div>
        ) : (
          <div className="table-scroll">
            <table className="score-table">
              <thead><tr><th>BATTER ID</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
              <tbody>{batters.map(([playerId, stat]) => (
                <tr key={playerId}>
                  <th scope="row">{playerId}{match?.currentBatters?.striker === playerId ? <span className="striker-mark"> *</span> : null}</th>
                  <td>{stat.runs}</td><td>{stat.balls}</td><td>{stat.fours}</td><td>{stat.sixes}</td>
                  <td>{stat.balls ? ((stat.runs * 100) / stat.balls).toFixed(1) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel stats-panel">
        <div className="panel-heading"><div><p className="eyebrow">BOWLING FIGURES</p><h2>Bowling</h2></div></div>
        {bowlers.length === 0 ? (
          <div className="empty-inline"><CircleHelp aria-hidden="true" size={16} /> Bowler-level figures are not available in this score snapshot.</div>
        ) : (
          <div className="table-scroll">
            <table className="score-table">
              <thead><tr><th>BOWLER ID</th><th>O</th><th>R</th><th>W</th><th>ECON</th></tr></thead>
              <tbody>{bowlers.map(([playerId, stat]) => (
                <tr key={playerId}>
                  <th scope="row">{playerId}</th>
                  <td>{formatLegalOvers(stat.balls)}</td><td>{stat.runs}</td><td>{stat.wickets}</td>
                  <td>{stat.balls ? ((stat.runs * 6) / stat.balls).toFixed(2) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="table-footnote">Maidens and player display names are not supplied by this match response.</p>
      </section>

      <section className="panel chart-panel">
        <div className="panel-heading"><div><p className="eyebrow">INNINGS FLOW</p><h2>Run progression</h2></div><span className="panel-icon cyan-icon"><BarChart3 aria-hidden="true" size={17} /></span></div>
        <RunsChart deliveries={currentInningsDeliveries as Delivery[]} />
      </section>
      <div className="scorecard-extras">
        {Object.entries(query.data.extras).map(([name, value]) => <span key={name}>{name} <strong>{value}</strong></span>)}
      </div>
    </div>
  );
}
