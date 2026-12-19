import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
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
    const body = await request.json();
    const state = await createDeliveryRequest({
      collectionPointId: String(body.collectionPointId || ""),
      shelterName: String(body.shelterName || ""),
      itemType: body.itemType,
      quantity: Number(body.quantity),
      coordinatorName: body.coordinatorName
        ? String(body.coordinatorName)
        : undefined,
    });
    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
