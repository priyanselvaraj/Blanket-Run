import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { registerLocalUser, type AuthUserRole } from "@/lib/auth-store";
import { ValidationError } from "@/lib/errors";
import { logStructured } from "@/lib/logger";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildSessionCookieHeader, isHttpsRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    enforceRateLimit(`register:${getClientIp(request)}`, 15, 60_000);
    const body = await request.json();
    const requestedRole = String(body.role || "volunteer").toLowerCase();
    if (requestedRole !== "volunteer" && requestedRole !== "coordinator") {
      throw new ValidationError(
        "Public registration supports 'volunteer' or 'coordinator' roles only."
      );
    }

    const { user, token } = registerLocalUser({
      name: String(body.name || ""),
      email: String(body.email || ""),
      password: String(body.password || ""),
      role: requestedRole as AuthUserRole,
    });
    logStructured("INFO", "user_registered", {
      userId: user.id,
      role: user.role,
    });
    const res = NextResponse.json({ user, token }, { status: 201 });
    res.headers.set(
      "Set-Cookie",
      buildSessionCookieHeader(token, isHttpsRequest(request))
    );
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
