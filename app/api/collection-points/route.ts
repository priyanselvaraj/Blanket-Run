import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { getAppState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getAppState();
    return NextResponse.json({ collectionPoints: state.collectionPoints });
  } catch (error) {
    return handleApiError(error);
  }
}
