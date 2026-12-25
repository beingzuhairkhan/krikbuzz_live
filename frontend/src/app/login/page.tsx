import { AuthForm } from "@/components/auth/auth-form";

export default function LoginPage() {
  return <main className="auth-page"><div aria-hidden="true" className="auth-ambient"><span /><span /></div><AuthForm mode="login" /></main>;
}
