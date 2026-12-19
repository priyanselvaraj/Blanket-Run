"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  HandHeart,
  KeyRound,
  LogIn,
  ShieldCheck,
  Snowflake,
  UserCheck,
  UserCog,
} from "lucide-react";
import {
  buildCognitoHostedUiUrl,
  isCognitoEnabled,
  loginLocalAccount,
  signInWithCognitoPassword,
  switchDemoRoleOnServer,
  type UserRole,
} from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const cognitoEnabled = isCognitoEnabled();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      if (cognitoEnabled) {
        await signInWithCognitoPassword(email, password);
      } else {
        await loginLocalAccount(email, password);
      }
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoQuickSignIn = async (role: UserRole) => {
    setError("");
    setSubmitting(true);
    try {
      await switchDemoRoleOnServer(role);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleHostedUi = () => {
    const url = buildCognitoHostedUiUrl();
    if (url) {
      window.location.href = url;
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-950">
      <header className="border-b border-slate-200 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500 text-slate-950">
              <Snowflake className="h-5 w-5 stroke-[2.25]" />
            </div>
            <div>
              <span className="block text-lg font-extrabold tracking-tight">
                Blanket Run
              </span>
              <span className="block text-[11px] font-medium text-slate-300">
                Winter Relief Logistics
              </span>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col items-center justify-center px-4 py-10 sm:px-6">
        <div className="grid w-full max-w-4xl grid-cols-1 gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Sign In Form */}
          <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-sky-100 p-2 text-sky-700">
                <LogIn className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-slate-950">
                  Sign in to Blanket Run
                </h1>
                <p className="text-xs font-medium text-slate-500">
                  {cognitoEnabled
                    ? "AWS Cognito authentication enabled"
                    : "Sign in with your volunteer or shelter coordinator account"}
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rohan@blanketrun.in"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {submitting ? "Signing in..." : "Sign In"}
              </button>
            </form>

            {cognitoEnabled && buildCognitoHostedUiUrl() && (
              <button
                type="button"
                onClick={handleHostedUi}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                <KeyRound className="h-4 w-4 text-sky-600" />
                Continue with AWS Cognito Hosted UI
              </button>
            )}

            <p className="mt-5 text-center text-xs font-medium text-slate-600">
              Need an account?{" "}
              <Link
                href="/register"
                className="font-bold text-sky-700 hover:underline"
              >
                Create a Volunteer or Coordinator account
              </Link>
            </p>
          </section>

          {/* 1-Click Demo & Seed Credentials Panel */}
          <aside className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700">
                <ShieldCheck className="h-4 w-4" />
                Instant Hackathon Demo Access
              </div>
              <h2 className="mt-2 text-base font-extrabold text-slate-950">
                1-Click Role Sign-In
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Jump straight into the live dashboard without blocking your demo. Each browser tab keeps its own session so you can race two volunteers side by side.
              </p>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleDemoQuickSignIn("volunteer")}
                  className="flex w-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left transition-colors hover:bg-emerald-100/70"
                >
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="h-4 w-4 text-emerald-700" />
                    <div>
                      <span className="block text-xs font-bold text-slate-950">
                        Demo Volunteer
                      </span>
                      <span className="block text-[11px] text-slate-600">
                        Rohan Verma · Claim &amp; deliver bundles
                      </span>
                    </div>
                  </div>
                  <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">
                    Enter
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDemoQuickSignIn("coordinator")}
                  className="flex w-full items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-left transition-colors hover:bg-indigo-100/70"
                >
                  <div className="flex items-center gap-2.5">
                    <UserCog className="h-4 w-4 text-indigo-700" />
                    <div>
                      <span className="block text-xs font-bold text-slate-950">
                        Demo Coordinator
                      </span>
                      <span className="block text-[11px] text-slate-600">
                        Meera Nair · Post &amp; edit shelter requests
                      </span>
                    </div>
                  </div>
                  <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white">
                    Enter
                  </span>
                </button>
              </div>
            </div>

            {!cognitoEnabled && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                <p className="flex items-center gap-1.5 font-bold text-slate-800">
                  <HandHeart className="h-3.5 w-3.5 text-sky-600" />
                  Pre-seeded Test Logins
                </p>
                <div className="mt-2 space-y-1.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("rohan@blanketrun.in");
                      setPassword("volunteer123");
                    }}
                    className="block w-full rounded-lg bg-white px-2.5 py-1.5 text-left text-slate-700 ring-1 ring-slate-200 hover:ring-sky-400"
                  >
                    rohan@blanketrun.in / volunteer123
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("meera@blanketrun.in");
                      setPassword("coordinator123");
                    }}
                    className="block w-full rounded-lg bg-white px-2.5 py-1.5 text-left text-slate-700 ring-1 ring-slate-200 hover:ring-sky-400"
                  >
                    meera@blanketrun.in / coordinator123
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
