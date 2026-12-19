import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { cancelClaimedPickup } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ reqId: string }> }
) {
  try {
    const claims = requireRole(request, ["volunteer", "coordinator", "admin"]);
    const { reqId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const isPrivileged =
      claims.role === "coordinator" || claims.role === "admin";
    const actorName = isPrivileged
      ? String(body.actorName || claims.name || "").trim()
      : claims.name;
    const state = await cancelClaimedPickup(reqId, actorName, isPrivileged);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
