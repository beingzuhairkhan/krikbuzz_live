import Link from "next/link";

export function MatchNotFoundState() {
  return (
    <section className="panel" role="alert">
      <h1>Match not found</h1>
      <p className="muted-copy">This match is unavailable.</p>
      <Link className="text-button" href="/matches">
        Back to matches
      </Link>
    </section>
  );
}
