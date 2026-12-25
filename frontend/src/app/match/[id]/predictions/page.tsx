"use client";

import { useParams } from "next/navigation";
import { PredictionPanel } from "@/components/match/prediction-panel";

export default function PredictionsPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="full-tool-page">
      <div className="page-intro"><p className="eyebrow lime-copy">READ THE OVER</p><h1>Make your call.</h1><p>Pick the runs bucket for the next eligible over. The backend decides when predictions close.</p></div>
      <PredictionPanel matchId={id} />
    </div>
  );
}
