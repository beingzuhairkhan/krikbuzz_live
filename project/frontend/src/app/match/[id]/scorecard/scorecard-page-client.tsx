"use client";

import { useParams } from "next/navigation";
import { ScorecardPanel } from "@/components/match/scorecard-panel";

export default function ScorecardPageClient() {
  const { id } = useParams<{ id: string }>();
  return <ScorecardPanel matchId={id} />;
}
