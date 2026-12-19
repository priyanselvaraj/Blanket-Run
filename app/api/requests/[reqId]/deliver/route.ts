import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { completeDelivery } from "@/lib/store";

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
    const claimedBy = isPrivileged
      ? String(body.claimedBy || body.volunteerId || claims.name || "").trim()
      : claims.name;
    const state = await completeDelivery(reqId, claimedBy, isPrivileged);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
