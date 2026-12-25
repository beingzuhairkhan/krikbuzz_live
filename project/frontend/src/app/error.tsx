"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCw } from "lucide-react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Route error", error.digest ?? error.name);
  }, [error]);

  return (
    <main className="match-page">
      <section className="panel signed-out-panel" role="alert">
        <AlertCircle aria-hidden="true" size={23} />
        <p className="eyebrow">MATCH CENTRE INTERRUPTION</p>
        <h1>That delivery did not land.</h1>
        <p>
          The page hit an unexpected error. Your current match data will reconnect
          when you retry.
        </p>
        <button className="button button-lime" onClick={reset} type="button">
          <RotateCw aria-hidden="true" size={15} />
          Try again
        </button>
      </section>
    </main>
  );
}
