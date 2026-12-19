import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { claimDeliveryPickup } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ reqId: string }> }
) {
  try {
    const claims = requireRole(request, ["volunteer", "coordinator", "admin"]);
    const { reqId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const volunteerId =
      String(body.volunteerId || body.volunteerName || "").trim() ||
      claims.name;
    const idempotencyKey = body.idempotencyKey
      ? String(body.idempotencyKey)
      : undefined;
    const state = await claimDeliveryPickup(reqId, volunteerId, idempotencyKey);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
