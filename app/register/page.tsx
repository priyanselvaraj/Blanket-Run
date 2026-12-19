"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Snowflake,
  UserCheck,
  UserCog,
  UserPlus,
} from "lucide-react";
import {
  confirmCognitoSignUp,
  isCognitoEnabled,
  registerLocalAccount,
  signInWithCognitoPassword,
  signUpWithCognito,
  type UserRole,
} from "@/lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const cognitoEnabled = isCognitoEnabled();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<UserRole>("volunteer");

  const [awaitingCode, setAwaitingCode] = useState(false);
  const [confirmationCode, setConfirmationCode] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (name.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      if (cognitoEnabled) {
        const res = await signUpWithCognito({ name, email, password, role });
        if (res.userConfirmed) {
          await signInWithCognitoPassword(email, password);
          router.push("/");
        } else {
          setAwaitingCode(true);
        }
      } else {
        await registerLocalAccount({ name, email, password, role });
        router.push("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!confirmationCode.trim()) {
      setError("Enter the verification code sent to your email.");
      return;
    }

    setSubmitting(true);
    try {
      await confirmCognitoSignUp(email, confirmationCode);
      await signInWithCognitoPassword(email, password);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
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
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-sky-100 p-2 text-sky-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-950">
                {awaitingCode ? "Verify Your Email" : "Create Blanket Run Account"}
              </h1>
              <p className="text-xs font-medium text-slate-500">
                {awaitingCode
                  ? `Enter the confirmation code sent to ${email}`
                  : "Join as a winter relief volunteer or shelter coordinator"}
              </p>
            </div>
          </div>

          {awaitingCode ? (
            <form onSubmit={handleConfirmCode} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="confirm-code"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Confirmation Code
                </label>
                <input
                  id="confirm-code"
                  type="text"
                  autoFocus
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                  placeholder="123456"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? "Verifying..." : "Confirm & Sign In"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              {/* Role Selection */}
              <div>
                <span className="block text-sm font-semibold text-slate-900">
                  Select Role
                </span>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRole("volunteer")}
                    className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-left transition-all ${
                      role === "volunteer"
                        ? "border-sky-600 bg-sky-50/70 ring-2 ring-sky-600/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <UserCheck
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        role === "volunteer" ? "text-sky-700" : "text-slate-400"
                      }`}
                    />
                    <div>
                      <span className="block text-xs font-bold text-slate-950">
                        Volunteer
                      </span>
                      <span className="mt-0.5 block text-[11px] text-slate-600">
                        Claim pickups &amp; deliver bundles
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole("coordinator")}
                    className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-left transition-all ${
                      role === "coordinator"
                        ? "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <UserCog
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        role === "coordinator"
                          ? "text-indigo-700"
                          : "text-slate-400"
                      }`}
                    />
                    <div>
                      <span className="block text-xs font-bold text-slate-950">
                        Shelter Coordinator
                      </span>
                      <span className="mt-0.5 block text-[11px] text-slate-600">
                        Post &amp; edit shelter needs
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ananya Gupta"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ananya@example.org"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Password
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="reg-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                </div>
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
                <UserPlus className="h-4 w-4" />
                {submitting ? "Creating Account..." : "Create Account"}
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-xs font-medium text-slate-600">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-bold text-sky-700 hover:underline"
            >
              Sign in here
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
