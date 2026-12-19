import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { completeDelivery } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const claims = requireRole(request, ["volunteer", "coordinator", "admin"]);
    const { id } = await context.params;
    const isPrivileged =
      claims.role === "coordinator" || claims.role === "admin";
    const state = await completeDelivery(id, claims.name, isPrivileged);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
