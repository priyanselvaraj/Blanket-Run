"use client";

import {
  BarChart3,
  Building2,
  CheckCircle2,
  Layers,
  ShieldCheck,
  Shirt,
  Users,
} from "lucide-react";
import type { AppStateSnapshot } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface AnalyticsClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

export function AnalyticsClient({
  initialState,
  initialAwsError,
}: AnalyticsClientProps) {
  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Impact Analytics"
      subtitle="Live calculated relief metrics across collection hubs, volunteers, and night shelters"
    >
      {({ state }) => {
        const a = state.analytics;
        const cards = [
          {
            label: "Total Blankets Collected",
            value: a.totalBlanketsCollected,
            sub: `${a.totalBlanketsAvailable} avail · ${a.totalBlanketsReserved} reserved · ${a.totalBlanketsDistributed} distributed`,
            icon: Layers,
          },
          {
            label: "Total Jackets Collected",
            value: a.totalJacketsCollected,
            sub: `${a.totalJacketsAvailable} avail · ${a.totalJacketsReserved} reserved · ${a.totalJacketsDistributed} distributed`,
            icon: Shirt,
          },
          {
            label: "Active Volunteers",
            value: a.activeVolunteers,
            sub: `${a.claimedPickups} pickups en route`,
            icon: Users,
          },
          {
            label: "Shelters Supported",
            value: a.sheltersSupported,
            sub: `${a.pendingRequests} open requests pending`,
            icon: Building2,
          },
          {
            label: "Completed Deliveries",
            value: a.completedDeliveries,
            sub: `${a.totalBlanketsDistributed + a.totalJacketsDistributed} total items delivered`,
            icon: CheckCircle2,
          },
          {
            label: "Double-Claims Blocked",
            value: a.conflictsBlocked,
            sub: "Atomic conditional lock protections triggered",
            icon: ShieldCheck,
          },
        ];

        const totalReqs =
          a.pendingRequests + a.claimedPickups + a.completedDeliveries;
        const completionPct =
          totalReqs > 0 ? Math.round((a.completedDeliveries / totalReqs) * 100) : 0;

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.label}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          {card.label}
                        </p>
                        <p className="mt-2 text-3xl font-extrabold text-slate-950">
                          {card.value}
                        </p>
                      </div>
                      <div className="rounded-xl bg-sky-50 p-2.5 text-sky-700">
                        <Icon className="h-5 w-5" />
                      </div>
                    </div>
                    <p className="mt-3 text-xs font-medium text-slate-600">
                      {card.sub}
                    </p>
                  </div>
                );
              })}
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-sky-600" />
                  <h2 className="text-base font-bold text-slate-950">
                    Dispatch Completion Progress
                  </h2>
                </div>
                <span className="text-sm font-extrabold text-emerald-700">
                  {completionPct}% Completed
                </span>
              </div>
              <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
              <p className="mt-3 text-xs text-slate-600">
                All metrics above are computed directly from live{" "}
                <code className="font-mono">CollectionPoints</code>,{" "}
                <code className="font-mono">Shelters</code>,{" "}
                <code className="font-mono">Deliveries</code>, and{" "}
                <code className="font-mono">ActivityLog</code> records.
              </p>
            </section>
          </div>
        );
      }}
    </ModulePageShell>
  );
}
