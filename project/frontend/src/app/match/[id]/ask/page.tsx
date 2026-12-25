"use client";

import { useParams } from "next/navigation";
import { AskPanel } from "@/components/match/ask-panel";

export default function AskMatchPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="full-tool-page">
      <div className="page-intro"><p className="eyebrow cyan-copy">MATCH INTELLIGENCE</p><h1>Ask the match.</h1><p>Questions are answered from this match’s grounded data. If a fact is not available, the assistant will say so.</p></div>
      <AskPanel matchId={id} />
    </div>
  );
}
