import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { loginLocalUser } from "@/lib/auth-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { user, token } = loginLocalUser({
      email: String(body.email || ""),
      password: String(body.password || ""),
    });
    return NextResponse.json({ user, token });
  } catch (error) {
    return handleApiError(error);
  }
}
