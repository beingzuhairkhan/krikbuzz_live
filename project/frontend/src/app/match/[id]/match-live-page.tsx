"use client";

import { useParams } from "next/navigation";
import { LiveOverview } from "@/components/match/live-overview";

export default function MatchLivePage() {
  const { id } = useParams<{ id: string }>();
  return <LiveOverview matchId={id} />;
}
