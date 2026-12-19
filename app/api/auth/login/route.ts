import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { loginLocalUser } from "@/lib/auth-store";
import { logStructured } from "@/lib/logger";
import { enforceRateLimit, getClientIp } from "@/lib/rate-limit";
import { buildSessionCookieHeader, isHttpsRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    enforceRateLimit(`login:${getClientIp(request)}`, 20, 60_000);
    const body = await request.json();
    const { user, token } = loginLocalUser({
      email: String(body.email || ""),
      password: String(body.password || ""),
    });
    logStructured("INFO", "user_login", {
      userId: user.id,
      role: user.role,
    });
    const res = NextResponse.json({ user, token });
    res.headers.set(
      "Set-Cookie",
      buildSessionCookieHeader(token, isHttpsRequest(request))
    );
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
