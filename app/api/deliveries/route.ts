import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { createDeliveryRequest, getAppState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getAppState();
    return NextResponse.json({ deliveries: state.deliveries });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const body = await request.json();
    const state = await createDeliveryRequest({
      collectionPointId: String(body.collectionPointId || ""),
      shelterName: String(body.shelterName || ""),
      itemType: body.itemType,
      quantity: Number(body.quantity),
      coordinatorName: claims.name,
    });
    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
