"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError, api } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth.store";

const authSchema = z.object({
  name: z.string().trim().max(80, "Name must be 80 characters or fewer.").optional(),
  email: z.string().trim().email("Enter a valid email address.").max(254, "Email is too long."),
  password: z.string().min(1, "Enter your password.").max(128, "Password is too long."),
});
type Values = z.infer<typeof authSchema>;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [showPassword, setShowPassword] = useState(false);
  const [waitedSeconds, setWaitedSeconds] = useState(0);
  const schema = useMemo(
    () =>
      authSchema.superRefine((values, context) => {
        if (isSignup && !values.name) {
          context.addIssue({ code: "custom", path: ["name"], message: "Enter your name." });
        }
        if (isSignup && values.password.length < 8) {
          context.addIssue({
            code: "custom",
            path: ["password"],
            message: "Password must be at least 8 characters.",
          });
        }
      }),
    [isSignup],
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const auth = useMutation({
    mutationFn: (values: Values) => isSignup
      ? api.signup({ name: values.name ?? "", email: values.email, password: values.password })
      : api.login({ email: values.email, password: values.password }),
    onSuccess: (result) => {
      setAuth(result);
      const candidate = new URLSearchParams(window.location.search).get("next");
      const returnPath = candidate?.startsWith("/") && !candidate.startsWith("//")
        ? candidate
        : "/match/demo";
      router.replace(returnPath);
      router.refresh();
    },
  });

  useEffect(() => {
    if (!auth.isPending) {
      setWaitedSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const update = () => setWaitedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [auth.isPending]);

  const onSubmit = form.handleSubmit((values) => auth.mutate(values));
  const error = auth.error;
  const message = error instanceof ApiError && error.status === 401
    ? "Email or password didn’t match."
    : error?.message;

  return (
    <section className="auth-card">
      <div className="auth-card-heading">
        <p className="eyebrow lime-copy">{isSignup ? "YOUR SEAT IN THE STAND" : "WELCOME BACK"}</p>
        <h1>{isSignup ? "Join the match." : "Back for the next over."}</h1>
        <p>{isSignup ? "Create a fan account to predict, chat and follow the leaderboard." : "Sign in to pick up where the match left you."}</p>
      </div>
      <form className="auth-form" method="post" onSubmit={onSubmit}>
        {isSignup && (
          <div className="field-group">
            <label htmlFor="auth-name">Name</label>
            <div className="input-wrap"><UserRound aria-hidden="true" size={16} /><input autoComplete="name" id="auth-name" placeholder="How should we call you?" {...form.register("name")} /></div>
            {form.formState.errors.name && <span className="form-error">{form.formState.errors.name.message}</span>}
          </div>
        )}
        <div className="field-group">
          <label htmlFor="auth-email">Email</label>
          <div className="input-wrap"><Mail aria-hidden="true" size={16} /><input autoComplete="email" id="auth-email" placeholder="you@example.com" type="email" {...form.register("email")} /></div>
          {form.formState.errors.email && <span className="form-error">{form.formState.errors.email.message}</span>}
        </div>
        <div className="field-group">
          <label htmlFor="auth-password">Password</label>
          <div className="input-wrap"><LockKeyhole aria-hidden="true" size={16} /><input autoComplete={isSignup ? "new-password" : "current-password"} id="auth-password" type={showPassword ? "text" : "password"} {...form.register("password")} /><button aria-label={showPassword ? "Hide password" : "Show password"} className="password-toggle" onClick={() => setShowPassword((value) => !value)} type="button">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
          {form.formState.errors.password && <span className="form-error">{form.formState.errors.password.message}</span>}
          {isSignup && <span className="field-hint">Use at least 8 characters. Your password is sent only to the backend over HTTPS in production.</span>}
        </div>
        {message && <div className="inline-notice error-copy" role="alert">{message}</div>}
        {auth.isPending && (
          <p aria-live="polite" className="auth-server-wait" role="status">
            <LoaderCircle aria-hidden="true" className="spin" size={15} />
            {waitedSeconds < 60
              ? `Waking up the server · ${60 - waitedSeconds}s remaining`
              : `Server is still waking up · ${waitedSeconds}s elapsed`}
          </p>
        )}
        <button className="button button-lime auth-submit" disabled={auth.isPending} type="submit">
          {auth.isPending ? <><LoaderCircle className="spin" size={17} /> {isSignup ? "Creating account…" : "Signing in…"}</> : isSignup ? "Create fan account" : "Sign in"}
        </button>
      </form>
      <p className="auth-switch">
        {isSignup ? "Already in the stand?" : "New to Krikbuzz?"}{" "}
        <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Create an account"}</Link>
      </p>
      <p className="auth-security">Fan accounts only. Admin access is never granted through public signup.</p>
    </section>
  );
}
