import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ConfigError, ForbiddenError, UnauthorizedError } from "./errors";

export type SessionRole = "volunteer" | "coordinator" | "admin";

export interface SessionClaims {
  sub: string;
  name: string;
  email: string;
  role: SessionRole;
  provider: "local" | "demo" | "cognito";
  iat: number;
  exp: number;
}

export const SESSION_COOKIE_NAME = "blanket_run_session";
const DEFAULT_TTL_SECONDS = 60 * 60 * 12; // 12 hours

declare global {
  // eslint-disable-next-line no-var
  var __blanketRunEphemeralSecret: string | undefined;
}

function getSigningSecret(): string {
  const configured = (process.env.AUTH_SECRET || "").trim();
  if (configured.length >= 16) {
    return configured;
  }
  const isStrictAws =
    process.env.APP_MODE === "aws" ||
    process.env.NEXT_PUBLIC_USE_MOCK === "false";
  if (isStrictAws && process.env.NODE_ENV === "production") {
    throw new ConfigError(
      "AUTH_SECRET (minimum 16 characters) must be configured in AWS production mode."
    );
  }
  if (!globalThis.__blanketRunEphemeralSecret) {
    globalThis.__blanketRunEphemeralSecret = randomBytes(32).toString("hex");
  }
  return globalThis.__blanketRunEphemeralSecret;
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function issueSignedToken(params: {
  sub: string;
  name: string;
  email: string;
  role: SessionRole;
  provider: "local" | "demo" | "cognito";
  ttlSeconds?: number;
}): { token: string; claims: SessionClaims } {
  const nowSec = Math.floor(Date.now() / 1000);
  const claims: SessionClaims = {
    sub: params.sub,
    name: params.name,
    email: params.email,
    role: params.role,
    provider: params.provider,
    iat: nowSec,
    exp: nowSec + (params.ttlSeconds ?? DEFAULT_TTL_SECONDS),
  };

  const encoded = Buffer.from(JSON.stringify(claims), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return { token: `${encoded}.${sig}`, claims };
}

export function verifySignedToken(token: string): SessionClaims {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new UnauthorizedError("Invalid session token format.");
  }
  const [encoded, providedSig] = parts;
  const expectedSig = signPayload(encoded);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new UnauthorizedError("Invalid or tampered session token.");
  }

  let claims: SessionClaims;
  try {
    claims = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new UnauthorizedError("Malformed session payload.");
  }

  if (!claims.exp || Math.floor(Date.now() / 1000) > claims.exp) {
    throw new UnauthorizedError("Session expired. Please sign in again.");
  }

  return claims;
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const map: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function authenticateRequest(request: Request): SessionClaims {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return verifySignedToken(bearer);
    }
  }

  const cookies = parseCookies(request.headers.get("cookie"));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return verifySignedToken(cookieToken);
  }

  throw new UnauthorizedError("Authentication required. Please sign in.");
}

export function requireRole(
  request: Request,
  allowedRoles: SessionRole[]
): SessionClaims {
  const claims = authenticateRequest(request);
  if (!allowedRoles.includes(claims.role)) {
    throw new ForbiddenError(
      `Role '${claims.role}' is not permitted for this action. Required: ${allowedRoles.join(" or ")}.`
    );
  }
  return claims;
}

export function buildSessionCookieHeader(
  token: string,
  isHttps = false,
  maxAgeSeconds = DEFAULT_TTL_SECONDS
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return request.url.startsWith("https://");
}

export function buildClearCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
