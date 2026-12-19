import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { claimDeliveryPickup } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const claims = requireRole(request, ["volunteer", "coordinator", "admin"]);
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const volunteerName =
      String(body.volunteerName || body.volunteerId || "").trim() ||
      claims.name;
    const state = await claimDeliveryPickup(id, volunteerName);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
