"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth.store";

export default function AdminPage() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const run = async (action: "start" | "stop" | "cycle") => {
    if (!token || user?.role !== "admin") return;
    setBusy(true);
    setNotice("");
    try {
      if (action === "start") await api.startSimulator(token);
      else if (action === "stop") await api.stopSimulator(token);
      else await api.startCycle("demo", token);
      setNotice(action === "cycle" ? "A new demo cycle has started." : `Simulator ${action === "start" ? "started" : "stopped"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Admin action failed.");
    } finally {
      setBusy(false);
    }
  };

  if (user?.role !== "admin") {
    return <main className="match-page"><section className="panel admin-denied"><p className="eyebrow">ADMIN ONLY</p><h1>Admin access required</h1><p>Sign in with an administrator account to manage the live match.</p><Link className="button button-lime" href="/login?next=%2Fadmin">Sign in</Link></section></main>;
  }

  return (
    <main className="match-page admin-page">
      <div className="page-intro"><p className="eyebrow">MATCH OPERATIONS</p><h1>Admin console</h1><p>Manage the simulator and demo match cycle.</p></div>
      <section aria-label="Simulator controls" className="panel admin-controls">
        <div><p className="eyebrow">LIVE ENGINE</p><h2>Simulator controls</h2><p>Changes apply to the demo match immediately.</p></div>
        <div className="admin-actions">
          <button className="button button-lime" disabled={busy} onClick={() => void run("start")} type="button">Start simulator</button>
          <button className="button button-outline" disabled={busy} onClick={() => void run("stop")} type="button">Stop simulator</button>
          <button className="button button-outline" disabled={busy} onClick={() => void run("cycle")} type="button">Start new cycle</button>
        </div>
        {notice && <p aria-live="polite" className="admin-notice" role="status">{notice}</p>}
      </section>
    </main>
  );
}
