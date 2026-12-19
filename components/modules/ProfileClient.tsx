"use client";

import { useEffect, useState } from "react";
import { Shield, UserCheck, Users } from "lucide-react";
import { fetchAdminUsers, updateAdminUserRole } from "@/lib/api-client";
import type { UserRole } from "@/lib/auth";
import type { AppStateSnapshot } from "@/lib/types";
import { ModulePageShell } from "../ModulePageShell";

interface ProfileClientProps {
  initialState: AppStateSnapshot;
  initialAwsError?: string | null;
}

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

function AdminUserPanel({
  isAdmin,
  onNotify,
  onError,
}: {
  isAdmin: boolean;
  onNotify: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    fetchAdminUsers()
      .then(setUsers)
      .catch(onError)
      .finally(() => setLoading(false));
  }, [isAdmin, onError]);

  if (!isAdmin) return null;

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await updateAdminUserRole(userId, role);
      const updated = await fetchAdminUsers();
      setUsers(updated);
      onNotify(`Updated user role to ${role.toUpperCase()}.`);
    } catch (err) {
      onError(err);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-2">
        <Users className="h-5 w-5 text-amber-600" />
        <h2 className="text-base font-bold text-slate-950">
          Admin User &amp; Role Management
        </h2>
      </div>
      {loading ? (
        <p className="text-xs text-slate-500">Loading users...</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4 font-bold text-slate-900">{u.name}</td>
                  <td className="py-3 pr-4 text-xs text-slate-600">{u.email}</td>
                  <td className="py-3">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        handleRoleChange(u.id, e.target.value as UserRole)
                      }
                      aria-label={`Role for ${u.name}`}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold"
                    >
                      <option value="volunteer">volunteer</option>
                      <option value="coordinator">coordinator</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ProfileClient({
  initialState,
  initialAwsError,
}: ProfileClientProps) {
  return (
    <ModulePageShell
      initialState={initialState}
      initialAwsError={initialAwsError}
      title="Profile & Settings"
      subtitle="Inspect your verified session, role permissions, and administrative user controls"
    >
      {({ session, notify, handleError }) => (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-sky-100 p-3 text-sky-700">
                <UserCheck className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  {session.actorId}
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  {session.email || "Local Demo Identity"} · Role:{" "}
                  <strong className="uppercase text-slate-800">
                    {session.role}
                  </strong>{" "}
                  · Provider: {session.provider}
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase text-emerald-700">
                  Volunteer
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  View requests, claim pickups atomically, release own claims,
                  and mark assigned deliveries delivered.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase text-indigo-700">
                  Coordinator
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Manage shelters, adjust hub inventory, record donations,
                  create/edit/cancel requests, and view analytics.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="flex items-center gap-1 text-xs font-bold uppercase text-amber-700">
                  <Shield className="h-3.5 w-3.5" /> Admin
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Full coordinator capabilities plus user &amp; role management
                  and system audit access.
                </p>
              </div>
            </div>
          </section>

          <AdminUserPanel
            isAdmin={session.role === "admin"}
            onNotify={(msg) =>
              notify({ type: "success", title: "Role Updated", message: msg })
            }
            onError={handleError}
          />
        </div>
      )}
    </ModulePageShell>
  );
}
