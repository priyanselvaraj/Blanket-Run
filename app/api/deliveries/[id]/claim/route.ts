import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { claimDeliveryPickup } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const volunteerName = String(body.volunteerName || "");
    const state = await claimDeliveryPickup(id, volunteerName);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
