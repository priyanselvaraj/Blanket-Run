"use client";

import { useState } from "react";
import { KeyRound, X } from "lucide-react";
import { signInWithCognitoPassword, type AuthSession } from "@/lib/auth";

interface CognitoSignInModalProps {
  open: boolean;
  onClose: () => void;
  onSignedIn: (session: AuthSession) => void;
}

export function CognitoSignInModal({
  open,
  onClose,
  onSignedIn,
}: CognitoSignInModalProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("Enter both username/email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const session = await signInWithCognitoPassword(username, password);
      onSignedIn(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cognito sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cognito-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-sky-100 p-2 text-sky-700">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="cognito-modal-title"
                className="text-lg font-bold text-slate-950"
              >
                AWS Cognito Sign In
              </h3>
              <p className="text-xs font-medium text-slate-500">
                Sign in to attach your Cognito JWT to requests
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="cognito-username"
              className="block text-sm font-semibold text-slate-900"
            >
              Email or Username
            </label>
            <input
              id="cognito-username"
              type="text"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
          </div>
          <div>
            <label
              htmlFor="cognito-password"
              className="block text-sm font-semibold text-slate-900"
            >
              Password
            </label>
            <input
              id="cognito-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-950 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-950 px-5 py-2 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
