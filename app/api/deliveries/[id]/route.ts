import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { cancelDeliveryRequest, updateDeliveryRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const state = await updateDeliveryRequest(id, {
      quantity: body.quantity !== undefined ? Number(body.quantity) : undefined,
      shelterName:
        body.shelterName !== undefined ? String(body.shelterName) : undefined,
      actor: body.actor !== undefined ? String(body.actor) : undefined,
    });
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const actor = url.searchParams.get("actor") ?? undefined;
    const state = await cancelDeliveryRequest(id, actor);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
