import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { editShelter } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const { id } = await context.params;
    const body = await request.json();
    const state = await editShelter(
      id,
      {
        name: body.name !== undefined ? String(body.name) : undefined,
        address: body.address !== undefined ? String(body.address) : undefined,
        area: body.area !== undefined ? String(body.area) : undefined,
        capacity:
          body.capacity !== undefined ? Number(body.capacity) : undefined,
        notes: body.notes !== undefined ? String(body.notes) : undefined,
        lat: body.lat !== undefined && body.lat !== "" ? Number(body.lat) : undefined,
        lng: body.lng !== undefined && body.lng !== "" ? Number(body.lng) : undefined,
      },
      claims.name
    );
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
