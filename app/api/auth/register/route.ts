import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { registerLocalUser, type AuthUserRole } from "@/lib/auth-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { user, token } = registerLocalUser({
      name: String(body.name || ""),
      email: String(body.email || ""),
      password: String(body.password || ""),
      role: (body.role === "coordinator" ? "coordinator" : "volunteer") as AuthUserRole,
    });
    return NextResponse.json({ user, token }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
