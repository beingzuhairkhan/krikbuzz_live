"use client";

import { useParams } from "next/navigation";
import { MatchShell } from "@/components/match/match-shell";

export default function MatchLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  return <MatchShell matchId={params.id}>{children}</MatchShell>;
}
