import { AlertCircle, LoaderCircle, RotateCw } from "lucide-react";

export function LoadingState({ label = "Loading match data" }: { label?: string }) {
  return (
    <div aria-live="polite" className="loading-state">
      <LoaderCircle aria-hidden="true" className="spin" size={18} />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  title = "We couldn’t load this right now",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="error-state" role="alert">
      <span className="error-icon"><AlertCircle aria-hidden="true" size={18} /></span>
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
        {onRetry && (
          <button className="text-button" onClick={onRetry} type="button">
            <RotateCw aria-hidden="true" size={14} /> Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function MatchSkeleton() {
  return (
    <div aria-label="Loading live match" className="score-skeleton">
      <div className="skeleton-line short" />
      <div className="skeleton-score" />
      <div className="skeleton-line" />
    </div>
  );
}
