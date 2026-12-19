import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { completeDelivery } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const state = await completeDelivery(id);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
