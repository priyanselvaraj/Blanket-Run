import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { authenticateRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const claims = authenticateRequest(request);
    return NextResponse.json({
      user: {
        id: claims.sub,
        name: claims.name,
        email: claims.email,
        role: claims.role,
        provider: claims.provider,
        exp: claims.exp,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
