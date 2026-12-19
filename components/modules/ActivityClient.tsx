"use client";

import { useState } from "react";
import { Activity, Search } from "lucide-react";
import type { ActivityAction, AppStateSnapshot } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface ActivityClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function ActivityClient({
  initialState,
  initialAwsError,
}: ActivityClientProps) {
  const [actionFilter, setActionFilter] = useState<"ALL" | ActivityAction>("ALL");
  const [search, setSearch] = useState("");

  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Activity History"
      subtitle="Full timestamped audit trail of requests, claims, lock conflicts, inventory changes, and deliveries"
    >
      {({ state }) => {
        const filtered = state.activityLog.filter((entry) => {
          if (actionFilter !== "ALL" && entry.action !== actionFilter) {
            return false;
          }
          if (!search.trim()) return true;
          const q = search.toLowerCase();
          return (
            entry.message.toLowerCase().includes(q) ||
            entry.actor.toLowerCase().includes(q) ||
            entry.action.toLowerCase().includes(q)
          );
        });

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <select
                value={actionFilter}
                onChange={(e) =>
                  setActionFilter(e.target.value as "ALL" | ActivityAction)
                }
                aria-label="Filter by activity type"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
              >
                <option value="ALL">All Events ({state.activityLog.length})</option>
                <option value="REQUEST_POSTED">Request Posted</option>
                <option value="PICKUP_CLAIMED">Pickup Claimed</option>
                <option value="CONFLICT_BLOCKED">Conflict Blocked</option>
                <option value="CLAIM_CANCELLED">Claim Released</option>
                <option value="DELIVERY_COMPLETED">Delivery Completed</option>
                <option value="SHELTER_REGISTERED">Shelter Registered</option>
                <option value="INVENTORY_ADDED">Inventory Adjusted</option>
                <option value="DONATION_RECORDED">Donation Recorded</option>
              </select>

              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search audit log..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs font-medium text-slate-950"
                />
              </div>
            </div>

            <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-6 py-2 shadow-sm">
              {filtered.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No activity entries match your filters.
                </p>
              ) : (
                filtered.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3.5 ${
                      entry.action === "CONFLICT_BLOCKED"
                        ? "my-1 rounded-xl bg-red-50/70 px-3"
                        : ""
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Activity className="h-3.5 w-3.5 text-sky-600" />
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-800">
                          {entry.action}
                        </span>
                        <span className="text-xs font-semibold text-slate-600">
                          by {entry.actor}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800">{entry.message}</p>
                    </div>
                    <time className="font-mono text-xs text-slate-400">
                      {new Date(entry.timestamp).toLocaleString()}
                    </time>
                  </div>
                ))
              )}
            </section>
          </div>
        );
      }}
    </ModulePageShell>
  );
}
