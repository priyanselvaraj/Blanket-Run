"use client";

import { Clock, MapPin, Warehouse } from "lucide-react";
import type { CollectionPoint } from "@/lib/types";

interface CollectionPointsGridProps {
  collectionPoints: CollectionPoint[];
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function CollectionPointsGrid({ collectionPoints }: CollectionPointsGridProps) {
  return (
    <section aria-label="Collection Points">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-950">Collection Points</h2>
          <p className="text-sm text-slate-600">
            Live winter bundle inventory across city drop-off hubs
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
          <Warehouse className="h-3.5 w-3.5 text-sky-600" />
          {collectionPoints.length} Active Hubs
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {collectionPoints.map((cp) => {
          const total = cp.blanketsAvailable + cp.jacketsAvailable;
          const isLow = total < 30;
          return (
            <div
              key={cp.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-950">{cp.name}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    {cp.location}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    isLow
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {isLow ? "Low Stock" : "Stocked"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-3.5 py-2.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-sky-800">
                    Blankets
                  </span>
                  <span className="mt-0.5 block text-2xl font-extrabold text-slate-950">
                    {cp.blanketsAvailable}
                  </span>
                </div>
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-indigo-800">
                    Jackets
                  </span>
                  <span className="mt-0.5 block text-2xl font-extrabold text-slate-950">
                    {cp.jacketsAvailable}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Updated {formatRelativeTime(cp.updatedAt)}
                </span>
                <span className="font-mono text-[11px] text-slate-400">{cp.id}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
