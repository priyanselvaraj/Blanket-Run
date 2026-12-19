"use client";

import {
  Activity,
  Building2,
  CheckCircle2,
  ChevronRight,
  Edit3,
  HeartHandshake,
  PackagePlus,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  Truck,
  Undo2,
  XCircle,
} from "lucide-react";
import type { ActivityAction, ActivityLogEntry } from "@/lib/types";

interface ActivityLogSidebarProps {
  entries: ActivityLogEntry[];
  isOpen: boolean;
  onToggle: () => void;
}

const ACTION_META: Record<
  ActivityAction,
  { label: string; icon: typeof Activity; badge: string }
> = {
  REQUEST_POSTED: {
    label: "Request Posted",
    icon: PlusCircle,
    badge: "bg-amber-100 text-amber-800",
  },
  PICKUP_CLAIMED: {
    label: "Pickup Claimed",
    icon: Truck,
    badge: "bg-sky-100 text-sky-800",
  },
  CLAIM_CANCELLED: {
    label: "Claim Released",
    icon: Undo2,
    badge: "bg-orange-100 text-orange-800",
  },
  CONFLICT_BLOCKED: {
    label: "Conflict Blocked",
    icon: ShieldAlert,
    badge: "bg-red-100 text-red-800",
  },
  DELIVERY_COMPLETED: {
    label: "Delivered",
    icon: CheckCircle2,
    badge: "bg-emerald-100 text-emerald-800",
  },
  REQUEST_UPDATED: {
    label: "Qty Updated",
    icon: Edit3,
    badge: "bg-indigo-100 text-indigo-800",
  },
  REQUEST_CANCELLED: {
    label: "Cancelled",
    icon: XCircle,
    badge: "bg-slate-200 text-slate-800",
  },
  SHELTER_REGISTERED: {
    label: "Shelter Added",
    icon: Building2,
    badge: "bg-teal-100 text-teal-800",
  },
  SHELTER_UPDATED: {
    label: "Shelter Edited",
    icon: Building2,
    badge: "bg-teal-100 text-teal-800",
  },
  INVENTORY_ADDED: {
    label: "Stock Updated",
    icon: PackagePlus,
    badge: "bg-cyan-100 text-cyan-800",
  },
  DONATION_RECORDED: {
    label: "Donation In",
    icon: HeartHandshake,
    badge: "bg-emerald-100 text-emerald-800",
  },
  SYSTEM_RESET: {
    label: "Seed Reset",
    icon: RotateCcw,
    badge: "bg-slate-200 text-slate-700",
  },
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ActivityLogSidebar({
  entries,
  isOpen,
  onToggle,
}: ActivityLogSidebarProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <aside
      aria-label="Live Activity Log"
      className="flex h-fit flex-col rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)]"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-950">
            Live Activity Log
          </h2>
        </div>
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          title="Collapse activity log"
        >
          Hide
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="divide-y divide-slate-100 overflow-y-auto px-4 py-2 lg:max-h-[calc(100vh-8.5rem)]">
        {entries.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-slate-500">
            No activity recorded yet.
          </p>
        ) : (
          entries.map((entry) => {
            const meta = ACTION_META[entry.action] ?? {
              label: entry.action,
              icon: Activity,
              badge: "bg-slate-100 text-slate-700",
            };
            const Icon = meta.icon;
            const isConflict = entry.action === "CONFLICT_BLOCKED";

            return (
              <div
                key={entry.id}
                className={`py-3 ${
                  isConflict
                    ? "my-1 rounded-xl border border-red-200 bg-red-50/70 px-2.5"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}
                  >
                    <Icon className="h-3 w-3" />
                    {meta.label}
                  </span>
                  <time
                    dateTime={entry.timestamp}
                    className="font-mono text-[11px] font-medium text-slate-400"
                  >
                    {formatTime(entry.timestamp)}
                  </time>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {entry.message}
                </p>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
