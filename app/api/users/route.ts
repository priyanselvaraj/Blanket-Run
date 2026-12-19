import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { listLocalUsers, updateLocalUserRole } from "@/lib/auth-store";
import { logStructured } from "@/lib/logger";
import { requireRole, type SessionRole } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    requireRole(request, ["admin"]);
    return NextResponse.json({ users: listLocalUsers() });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = requireRole(request, ["admin"]);
    const body = await request.json();
    const updated = updateLocalUserRole(
      String(body.userId || ""),
      String(body.role || "").toLowerCase() as SessionRole
    );
    logStructured("INFO", "admin_updated_user_role", {
      adminId: admin.sub,
      targetUserId: updated.id,
      newRole: updated.role,
    });
    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
