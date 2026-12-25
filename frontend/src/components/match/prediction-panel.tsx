"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, CircleHelp, LockKeyhole, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ApiError, api } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth.store";
import { useMatchStore } from "@/stores/match.store";

const buckets = [
  { value: "0-5", label: "0 — 5", descriptor: "A tight over" },
  { value: "6-10", label: "6 — 10", descriptor: "Runs in rhythm" },
  { value: "11+", label: "11+", descriptor: "A big over" },
] as const;

export function PredictionPanel({
  matchId,
  compact = false,
}: {
  matchId: string;
  compact?: boolean;
}) {
  const match = useMatchStore((state) => state.match);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<
    (typeof buckets)[number]["value"] | null
  >(null);
  const reduceMotion = useReducedMotion();
  const currentOverStarted = Boolean(
    match &&
    (match.legalBalls % 6 > 0 ||
      (match.legalBalls === 0 && match.currentBatters)),
  );
  const over = match ? match.over + (currentOverStarted ? 2 : 1) : 1;
  const canPredict = match?.status === "live" && over <= 20;
  const previous = useQuery({
    queryKey: ["my-predictions", matchId, user?.id],
    queryFn: () => api.myPredictions(matchId, token ?? ""),
    enabled: Boolean(user && token),
  });
  const submission = useMutation({
    mutationFn: async () => {
      if (!token || !match || !selected)
        throw new Error("Choose a bucket and sign in first.");
      return api.predict(
        matchId,
        token,
        { innings: match.innings, over, bucket: selected },
        crypto.randomUUID(),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["my-predictions", matchId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["leaderboard", matchId],
      });
    },
  });
  const error = submission.error;
  const conflict = error instanceof ApiError && error.status === 409;

  return (
    <section
      className={`panel prediction-panel ${compact ? "compact-panel" : ""}`}
    >
      <div className="panel-heading">
        <div>
          <p className="eyebrow lime-copy">YOUR CALL</p>
          <h2>Predict the next over</h2>
        </div>
        <span className="panel-icon lime-icon">
          <Sparkles aria-hidden="true" size={17} />
        </span>
      </div>
      {match ? (
        <p className="panel-subtitle">
          Innings {match.innings} <span>·</span> Over {over}
        </p>
      ) : (
        <p className="panel-subtitle">Waiting for match state</p>
      )}
      {!canPredict && match && (
        <div className="inline-notice">
          <LockKeyhole aria-hidden="true" size={15} /> Predictions are closed
          for this match state.
        </div>
      )}
      <div aria-label="Choose expected runs" className="prediction-options">
        {buckets.map((bucket) => {
          const isSelected = selected === bucket.value;
          return (
            <motion.button
              aria-pressed={isSelected}
              className={`prediction-option ${isSelected ? "selected" : ""}`}
              disabled={
                !canPredict || submission.isPending || submission.isSuccess
              }
              key={bucket.value}
              onClick={() => setSelected(bucket.value)}
              type="button"
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
            >
              <span className="prediction-range">{bucket.label}</span>
              <span className="prediction-descriptor">{bucket.descriptor}</span>
              {isSelected && (
                <Check
                  aria-hidden="true"
                  className="prediction-check"
                  size={14}
                />
              )}
            </motion.button>
          );
        })}
      </div>
      {user ? (
        <button
          className="button button-lime predict-submit"
          disabled={
            !selected ||
            !canPredict ||
            submission.isPending ||
            submission.isSuccess
          }
          onClick={() => submission.mutate()}
          type="button"
        >
          {submission.isPending
            ? "Submitting…"
            : submission.isSuccess
              ? "Prediction locked in"
              : "Lock in prediction"}
        </button>
      ) : (
        <Link
          className="button button-lime predict-submit"
          href={`/login?next=${encodeURIComponent(`/match/${matchId}/predictions`)}`}
        >
          Sign in to predict
        </Link>
      )}
      {submission.isSuccess && (
        <div className="success-notice" role="status">
          <Check aria-hidden="true" size={15} /> Your {submission.data.bucket}{" "}
          pick is in. The server will lock it when the over starts.
        </div>
      )}
      {error && (
        <div
          className={`inline-notice ${conflict ? "" : "error-copy"}`}
          role="alert"
        >
          {conflict
            ? "That over has started or closed. The server has locked predictions."
            : error.message}
        </div>
      )}
      {previous.data && previous.data.length > 0 && (
        <p className="previous-pick">
          Latest submitted pick:{" "}
          <strong>{String(previous.data[0].bucket ?? "—")}</strong>
          {typeof previous.data[0].points === "number" && (
            <span> · {String(previous.data[0].points)} pts</span>
          )}
        </p>
      )}
      {!compact && (
        <p className="scoring-note">
          10 points exact <span>·</span> 3 points for an adjacent bucket
        </p>
      )}
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <button className="rules-trigger" type="button">
            <CircleHelp aria-hidden="true" size={13} /> How points work
          </button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            aria-describedby="prediction-rules-description"
            className="dialog-content"
          >
            <Dialog.Close
              aria-label="Close scoring rules"
              className="dialog-close"
            >
              <X size={17} />
            </Dialog.Close>
            <p className="eyebrow lime-copy">PREDICTION SCORING</p>
            <Dialog.Title className="dialog-title">
              Every over counts.
            </Dialog.Title>
            <Dialog.Description
              className="dialog-description"
              id="prediction-rules-description"
            >
              Exact bucket earns 10 points. An immediately adjacent bucket earns
              3 points. All other outcomes earn 0. The backend settles the
              result from recorded deliveries.
            </Dialog.Description>
            <div className="rules-buckets">
              <span>0–5</span>
              <span>6–10</span>
              <span>11+</span>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
