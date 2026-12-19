import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { resetDemoState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    let wipeLogs = false;
    try {
      const body = await request.json();
      wipeLogs = Boolean(body?.wipeLogs);
    } catch {
      // Optional JSON body
    }
    const state = await resetDemoState(wipeLogs);
    return NextResponse.json(state);
  } catch (error) {
    return handleApiError(error);
  }
}
