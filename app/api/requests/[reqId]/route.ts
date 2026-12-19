import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { cancelDeliveryRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ reqId: string }> }
) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const { reqId } = await context.params;
    const state = await cancelDeliveryRequest(reqId, claims.name);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
