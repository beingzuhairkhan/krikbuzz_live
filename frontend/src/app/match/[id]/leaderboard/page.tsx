"use client";

import { useParams } from "next/navigation";
import { LeaderboardPanel } from "@/components/match/leaderboard-panel";

export default function LeaderboardPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="full-tool-page">
      <div className="page-intro"><p className="eyebrow cyan-copy">POINTS ON THE BOARD</p><h1>Fan leaderboard.</h1><p>Ranks update when predictions settle. Every point comes from a server-scored over.</p></div>
      <LeaderboardPanel matchId={id} />
    </div>
  );
}
