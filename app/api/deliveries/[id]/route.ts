import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { cancelDeliveryRequest, updateDeliveryRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const { id } = await context.params;
    const body = await request.json();
    const state = await updateDeliveryRequest(id, {
      quantity: body.quantity !== undefined ? Number(body.quantity) : undefined,
      shelterName:
        body.shelterName !== undefined ? String(body.shelterName) : undefined,
      version: body.version !== undefined ? Number(body.version) : undefined,
      actor: claims.name,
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
    const claims = requireRole(request, ["coordinator", "admin"]);
    const { id } = await context.params;
    const state = await cancelDeliveryRequest(id, claims.name);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
