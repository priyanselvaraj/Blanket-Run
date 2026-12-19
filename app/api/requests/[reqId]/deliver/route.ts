import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { completeDelivery } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ reqId: string }> }
) {
  try {
    const { reqId } = await context.params;
    let claimedBy: string | undefined;
    try {
      const body = await request.json();
      claimedBy = body.claimedBy || body.volunteerId || undefined;
    } catch {
      // Optional body
    }
    const state = await completeDelivery(reqId, claimedBy);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
