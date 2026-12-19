import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { adjustHubInventory } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const body = await request.json();
    const state = await adjustHubInventory({
      collectionPointId: String(body.collectionPointId || ""),
      blanketsDelta: Number(body.blanketsDelta || 0),
      jacketsDelta: Number(body.jacketsDelta || 0),
      reason: body.reason ? String(body.reason) : undefined,
      actor: claims.name,
    });
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
