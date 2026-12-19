import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { issueDemoUserSession, type AuthUserRole } from "@/lib/auth-store";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { buildSessionCookieHeader, isHttpsRequest } from "@/lib/session";
import { isMockMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!isMockMode()) {
      throw new ForbiddenError(
        "Demo quick-login is disabled when running in AWS Production mode."
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawRole = String(body.role || "volunteer").toLowerCase();
    if (
      rawRole !== "volunteer" &&
      rawRole !== "coordinator" &&
      rawRole !== "admin"
    ) {
      throw new ValidationError(
        "Demo role must be volunteer, coordinator, or admin."
      );
    }

    const { user, token } = issueDemoUserSession(
      rawRole as AuthUserRole,
      typeof body.name === "string" ? body.name : undefined
    );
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
