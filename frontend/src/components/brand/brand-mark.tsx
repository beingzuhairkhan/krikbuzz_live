import Link from "next/link";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link aria-label="Krikbuzz Live home" className="brand-lockup" href="/">
      <svg aria-hidden="true" className="brand-ball" viewBox="0 0 42 42">
        <circle cx="21" cy="21" r="19" fill="currentColor" />
        <path
          d="M12.5 5.3c8.3 7 11 15.9 17 31.4M29.5 5.3c-8.3 7-11 15.9-17 31.4"
          fill="none"
          stroke="#121716"
          strokeLinecap="round"
          strokeWidth="1.5"
          opacity=".8"
        />
        <path
          d="m15.4 8.7 2.2-1.6m-1 5.6 2.2-1.6m-.7 5.6 2.2-1.6m-.5 5.6 2.2-1.6m-.4 5.6 2.2-1.6m-.5 5.6 2.2-1.6m-.7 5.5 2.2-1.6M26.6 8.7l-2.2-1.6m1 5.6-2.2-1.6m.7 5.6-2.2-1.6m.5 5.6-2.2-1.6m.4 5.6-2.2-1.6m.5 5.6-2.2-1.6m.7 5.5-2.2-1.6"
          fill="none"
          stroke="#121716"
          strokeLinecap="round"
          strokeWidth="1"
          opacity=".72"
        />
      </svg>
      <span className="brand-word">
        KRIKBUZZ <span>LIVE</span>
        {!compact && <small>EVERY BALL. EVERY MOMENT.</small>}
      </span>
    </Link>
  );
}
