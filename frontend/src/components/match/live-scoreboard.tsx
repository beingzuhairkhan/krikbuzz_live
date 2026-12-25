"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, CircleDot, Radio, TrendingUp } from "lucide-react";
import Link from "next/link";
import { deliveryLabel } from "@/lib/cricket";
import { useMatchStore } from "@/stores/match.store";
import type { Delivery, MatchSnapshot } from "@/types/api";
import { useEffect, useState } from "react";
import { ConnectionStatusBadge } from "./connection-status";
import { TeamBadge } from "./team-badge";

function ballTone(delivery: Delivery): string {
  if (delivery.wicket) return "wicket";
  if (delivery.runsOffBat === 4) return "four";
  if (delivery.runsOffBat === 6) return "six";
  return Object.values(delivery.extras).some((runs) => runs > 0) ? "extra" : "";
}

export function LiveScoreboard({ match }: { match: MatchSnapshot }) {
  const deliveries = useMatchStore((state) => state.deliveries);
  const connection = useMatchStore((state) => state.connection);
  const reduceMotion = useReducedMotion();
  const recent = deliveries.slice(-6);
  const inningsDeliveries = deliveries.filter((delivery) => delivery.cycle === match.cycle && delivery.innings === match.innings);
  const latestDelivery = inningsDeliveries.at(-1);
  const currentOver = latestDelivery
    ? inningsDeliveries.filter((delivery) => delivery.over === latestDelivery.over)
    : [];
  const [wicketFlashSeq, setWicketFlashSeq] = useState<number | null>(null);
  const isLive = match.status === "live";

  useEffect(() => {
    if (!latestDelivery?.wicket) return;
    setWicketFlashSeq(latestDelivery.seq);
    const timeout = window.setTimeout(() => setWicketFlashSeq(null), 700);
    return () => window.clearTimeout(timeout);
  }, [latestDelivery?.seq, latestDelivery?.wicket]);

  return (
    <section aria-label="Live scoreboard" className={`score-hero ${wicketFlashSeq === latestDelivery?.seq ? "wicket-flash" : ""}`}>
      <div className="score-hero-glow" aria-hidden="true" />
      <div className="pitch-lines" aria-hidden="true" />
      <div className="score-hero-top">
        <div className="match-meta">
          <span className="eyebrow">{match.publicId.toUpperCase()} <span className="meta-divider">/</span> CYCLE {match.cycle}</span>
          <span className="innings-chip">INNINGS {match.innings}</span>
        </div>
        <ConnectionStatusBadge status={connection} />
      </div>

      <div className="score-main">
        <div className="team-score team-score-home">
          <TeamBadge team={match.teamA} />
          <div className="team-copy">
            <span className="team-name">{match.teamA.name}</span>
            <span className="team-short">{match.teamA.short}</span>
          </div>
        </div>
        <motion.div
          animate={reduceMotion ? undefined : { opacity: [0.85, 1], y: [3, 0] }}
          className="score-block"
          key={`${match.runs}-${match.wickets}-${match.legalBalls}`}
          transition={{ duration: 0.24, ease: "easeOut" }}
        >
          <div className="score-value tabular">{match.runs}<span className="score-slash">/</span>{match.wickets}</div>
          <div className="score-overs">
            <span>OVERS</span>
            <strong className="tabular">{match.overs}</strong>
            {isLive && <span className="score-live-mark"><Radio aria-hidden="true" size={13} /> LIVE</span>}
          </div>
        </motion.div>
        <div className="team-score team-score-away">
          <TeamBadge team={match.teamB} tone="cyan" />
          <div className="team-copy">
            <span className="team-name">{match.teamB.name}</span>
            <span className="team-short">{match.teamB.short}</span>
          </div>
        </div>
      </div>

      <div className="score-hero-bottom">
        <div className="score-stat">
          <TrendingUp aria-hidden="true" size={15} />
          <span>RUN RATE</span>
          <strong className="tabular">{match.runRate.toFixed(2)}</strong>
        </div>
        <div className="score-stat">
          <CircleDot aria-hidden="true" size={14} />
          <span>LEGAL BALLS</span>
          <strong className="tabular">{match.legalBalls}</strong>
        </div>
        <div className="score-stat deliveries-stat">
          <span className="score-stat-label">LAST SIX</span>
          <div aria-label="Last six deliveries" className="ball-strip">
            {recent.length > 0 ? recent.map((delivery) => (
              <motion.span
                animate={reduceMotion ? undefined : { scale: [0.7, 1] }}
                className={`ball-chip ${ballTone(delivery)}`}
                key={`${delivery.matchId}-${delivery.seq}`}
                title={`Over ${delivery.over}, ball ${delivery.ballInOver}: ${deliveryLabel(delivery)}`}
                transition={{ duration: 0.18 }}
              >
                {deliveryLabel(delivery)}
              </motion.span>
            )) : <span className="muted-copy">Waiting for the first delivery</span>}
          </div>
        </div>
      </div>
      {currentOver.length > 0 && (
        <div className="current-over-row">
          <span className="score-stat-label">CURRENT OVER</span>
          <div aria-label="Current over deliveries" className="ball-strip">
            {currentOver.map((delivery) => {
              const label = deliveryLabel(delivery);
              const tone = ballTone(delivery);
              return <span className={`ball-chip ${tone}`} key={`over-${delivery.seq}`} title={`Ball ${delivery.ballInOver}: ${label}`}>{label}</span>;
            })}
          </div>
        </div>
      )}
      <Link aria-label="Open full live centre" className="score-hero-link" href={`/match/${match.publicId}`}>
        <ArrowUpRight aria-hidden="true" size={17} />
      </Link>
    </section>
  );
}
