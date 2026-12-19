import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { cancelDeliveryRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ reqId: string }> }
) {
  try {
    const roleHeader = (request.headers.get("x-actor-role") || "").toLowerCase();
    if (roleHeader === "volunteer") {
      return NextResponse.json(
        {
          error: "COORDINATOR_ROLE_REQUIRED",
          message: "Switch to Coordinator role to cancel shelter requests.",
        },
        { status: 403 }
      );
    }
    const { reqId } = await context.params;
    const url = new URL(request.url);
    const actor =
      url.searchParams.get("actor") ??
      request.headers.get("x-actor-id") ??
      undefined;
    const state = await cancelDeliveryRequest(reqId, actor);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
