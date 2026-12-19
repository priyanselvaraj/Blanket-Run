"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  Database,
  HandHeart,
  HeartHandshake,
  Home,
  LogIn,
  LogOut,
  Menu,
  Package,
  Shield,
  Snowflake,
  Truck,
  UserCheck,
  UserCog,
  UserPlus,
  Warehouse,
  X,
} from "lucide-react";
import type { AuthSession, UserRole } from "@/lib/auth";

interface PlatformShellProps {
  mode: "mock" | "aws";
  session: AuthSession | null;
  cognitoEnabled?: boolean;
  onSwitchDemoRole?: (role: UserRole) => void;
  onSignOut?: () => void;
  onCognitoClick?: () => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview & Dispatch", icon: Home },
  { href: "/volunteer", label: "Volunteer Dashboard", icon: HandHeart },
  { href: "/coordinator", label: "Coordinator Console", icon: ClipboardList },
  { href: "/shelters", label: "Shelter Management", icon: Building2 },
  { href: "/inventory", label: "Inventory Management", icon: Warehouse },
  { href: "/donations", label: "Donation Management", icon: HeartHandshake },
  { href: "/requests", label: "Pickup Requests", icon: Package },
  { href: "/deliveries", label: "Delivery Tracking", icon: Truck },
  { href: "/activity", label: "Activity History", icon: Activity },
  { href: "/analytics", label: "Impact Analytics", icon: BarChart3 },
  { href: "/profile", label: "Profile & Settings", icon: Shield },
];

export function PlatformShell({
  mode,
  session,
  cognitoEnabled = false,
  onSwitchDemoRole,
  onSignOut,
  onCognitoClick,
  headerActions,
  children,
}: PlatformShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const roleIcon =
    session?.role === "admin" ? (
      <Shield className="h-3.5 w-3.5 text-amber-600" />
    ) : session?.role === "coordinator" ? (
      <UserCog className="h-3.5 w-3.5 text-indigo-600" />
    ) : (
      <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
    );

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Platform Navigation" className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              active
                ? "bg-slate-950 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
            }`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 ${
                active ? "text-sky-400" : "text-slate-400"
              }`}
            />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-950">
      {/* Top Global Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-200 hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link href="/" className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500 text-slate-950 shadow-inner">
                <Snowflake className="h-5 w-5 stroke-[2.25]" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-extrabold tracking-tight text-white">
                    Blanket Run
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      mode === "mock"
                        ? "border-sky-400/30 bg-sky-500/15 text-sky-300"
                        : "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    <Database className="h-3 w-3" />
                    {mode === "mock"
                      ? "Mock Mode · Atomic Lock (Local)"
                      : "Live AWS · DynamoDB Lock"}
                  </span>
                </div>
                <p className="hidden text-[11px] font-medium text-slate-300 sm:block">
                  Winter relief logistics between city hubs &amp; night shelters
                </p>
              </div>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {headerActions}

            <div className="inline-flex items-center gap-2 border-l border-slate-800 pl-2.5">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-sky-400 hover:bg-slate-800"
              >
                <LogIn className="h-3.5 w-3.5 text-sky-400" />
                Login
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-sm transition-colors hover:bg-sky-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Register
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 flex-col bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-sm font-extrabold text-slate-950">
                Navigation
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Main Layout with Sidebar */}
      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
            <p className="mb-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Operations
            </p>
            {renderNavLinks()}
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          {/* Active Session & Role Switcher Strip */}
          {session && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800">
                  {roleIcon}
                  {session.actorId} ·{" "}
                  <span className="uppercase">{session.role}</span>
                  <span className="text-[10px] font-medium text-slate-400">
                    (
                    {session.provider === "cognito"
                      ? "Cognito"
                      : session.provider === "local"
                      ? "Account"
                      : "Demo"}
                    )
                  </span>
                </span>
                {session.provider !== "demo" && onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <LogOut className="h-3 w-3" />
                    Sign Out
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {cognitoEnabled && onCognitoClick && (
                  <button
                    type="button"
                    onClick={onCognitoClick}
                    className="rounded-lg bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700"
                  >
                    Cognito Sign In
                  </button>
                )}
                {mode === "mock" && onSwitchDemoRole && (
                  <div
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
                    role="group"
                    aria-label="1-Click Demo Role Sign-in"
                  >
                    {(["volunteer", "coordinator", "admin"] as UserRole[]).map(
                      (role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => onSwitchDemoRole(role)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-bold capitalize transition-colors ${
                            session.role === role
                              ? "bg-white text-slate-950 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {role}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}
