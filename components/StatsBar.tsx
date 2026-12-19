"use client";

import { Layers, PackageCheck, ShieldAlert, Shirt, Truck } from "lucide-react";
import type { CollectionPoint, Delivery } from "@/lib/types";

interface StatsBarProps {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
}

export function StatsBar({ collectionPoints, deliveries }: StatsBarProps) {
  const totalBlankets = collectionPoints.reduce(
    (sum, cp) => sum + cp.blanketsAvailable,
    0
  );
  const totalJackets = collectionPoints.reduce(
    (sum, cp) => sum + cp.jacketsAvailable,
    0
  );
  const openRequests = deliveries.filter((d) => d.status === "OPEN").length;
  const activePickups = deliveries.filter((d) => d.status === "CLAIMED").length;
  const deliveredCount = deliveries.filter((d) => d.status === "DELIVERED").length;

  const cards = [
    {
      label: "Total Blankets Available",
      value: totalBlankets,
      sub: `Across ${collectionPoints.length} collection hubs`,
      icon: Layers,
      accent: "bg-sky-50 text-sky-700 border-sky-200",
      valueColor: "text-slate-950",
    },
    {
      label: "Jackets Available",
      value: totalJackets,
      sub: `${deliveredCount} bundles delivered today`,
      icon: Shirt,
      accent: "bg-indigo-50 text-indigo-700 border-indigo-200",
      valueColor: "text-slate-950",
    },
    {
      label: "Open Requests",
      value: openRequests,
      sub: openRequests > 0 ? "Needs volunteer pickup" : "All shelter needs covered",
      icon: ShieldAlert,
      accent: "bg-amber-50 text-amber-700 border-amber-200",
      valueColor: openRequests > 0 ? "text-amber-700" : "text-slate-950",
    },
    {
      label: "Active Pickups",
      value: activePickups,
      sub: "En route to shelters",
      icon: activePickups > 0 ? Truck : PackageCheck,
      accent: "bg-emerald-50 text-emerald-700 border-emerald-200",
      valueColor: "text-emerald-700",
    },
  ];

  return (
    <section aria-label="Relief Inventory Summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </p>
                <p className={`mt-2 text-3xl font-extrabold tracking-tight ${card.valueColor}`}>
                  {card.value}
                </p>
              </div>
              <div className={`rounded-xl border p-2.5 ${card.accent}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-3 text-xs font-medium text-slate-500">{card.sub}</p>
          </div>
        );
      })}
    </section>
  );
}
