"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LogOut, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useAuthStore } from "@/stores/auth.store";
import { api } from "@/lib/api/client";
import { LoadingState } from "@/components/ui/feedback";

export default function ProfilePage() {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const profile = useQuery({ queryKey: ["profile", user?.id], queryFn: () => api.me(token ?? ""), enabled: Boolean(token) });

  if (!user || !token) {
    return <main className="profile-page"><div className="panel signed-out-panel"><UserRound aria-hidden="true" size={24} /><p className="eyebrow">YOUR MATCHDAY PROFILE</p><h1>Sign in to see your profile.</h1><p>Account details and predictions are available for the current session.</p><Link className="button button-lime" href="/login">Sign in <ArrowRight size={15} /></Link></div></main>;
  }

  return (
    <main className="profile-page">
      <div className="page-intro"><p className="eyebrow lime-copy">YOUR ACCOUNT</p><h1>In the stand.</h1><p>Fan profile and account access.</p></div>
      {profile.isPending ? <LoadingState label="Loading your profile" /> : profile.isError ? <div className="inline-notice error-copy" role="alert">{profile.error.message}</div> : (
        <section className="panel profile-card">
          <span className="profile-avatar"><UserRound aria-hidden="true" size={27} /></span>
          <div className="profile-details">
            <p className="eyebrow">FAN PROFILE</p>
            <h2>{profile.data.name}</h2>
            <p>{profile.data.email}</p>
            <span className="role-badge"><ShieldCheck aria-hidden="true" size={13} /> {profile.data.role}</span>
          </div>
          <button className="button button-outline" onClick={() => logout()} type="button"><LogOut size={15} /> Sign out</button>
        </section>
      )}
      <p className="data-note">Your access token is scoped to this browser tab, restored after refresh, and checked by the backend. It is not written to local storage.</p>
    </main>
  );
}
