import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { getAppState, registerShelter } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getAppState();
    return NextResponse.json({ shelters: state.shelters });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const body = await request.json();
    const state = await registerShelter(
      {
        name: String(body.name || ""),
        address: String(body.address || ""),
        area: String(body.area || ""),
        capacity: Number(body.capacity),
        notes: body.notes ? String(body.notes) : undefined,
        lat: body.lat !== undefined && body.lat !== "" ? Number(body.lat) : undefined,
        lng: body.lng !== undefined && body.lng !== "" ? Number(body.lng) : undefined,
      },
      claims.name
    );
    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
