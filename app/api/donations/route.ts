import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { getAppState, recordHubDonation } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getAppState();
    return NextResponse.json({ donations: state.donations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const body = await request.json();
    const state = await recordHubDonation({
      collectionPointId: String(body.collectionPointId || ""),
      donorLabel: String(body.donorLabel || ""),
      itemType: body.itemType,
      quantity: Number(body.quantity),
      notes: body.notes ? String(body.notes) : undefined,
      recordedBy: claims.name,
    });
    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
