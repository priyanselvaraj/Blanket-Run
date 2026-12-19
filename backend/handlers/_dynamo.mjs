import { createHmac, timingSafeEqual } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

export const AWS_REGION = process.env.AWS_REGION || "ap-south-1";
export const TABLE_NAME = process.env.TABLE_NAME || "BlanketRunTable";
const CONFIGURED_ALLOWED_ORIGIN = (
  process.env.NEXT_PUBLIC_ALLOWED_ORIGIN ||
  process.env.ALLOWED_ORIGIN ||
  ""
).trim();

const rawClient = new DynamoDBClient({ region: AWS_REGION });

export const ddb = DynamoDBDocumentClient.from(rawClient, {
  marshallOptions: { removeUndefinedValues: true },
});

export function logLambda(level, eventName, meta = {}) {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: "blanket-run-lambda",
      event: eventName,
      ...meta,
    })
  );
}

function resolveAllowedOrigin(event) {
  const reqOrigin =
    event?.headers?.origin || event?.headers?.Origin || "";
  const allowed = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    ...(CONFIGURED_ALLOWED_ORIGIN ? [CONFIGURED_ALLOWED_ORIGIN] : []),
  ];
  if (reqOrigin && allowed.includes(reqOrigin)) {
    return reqOrigin;
  }
  return CONFIGURED_ALLOWED_ORIGIN || "http://localhost:3000";
}

function verifyHmacSessionToken(token) {
  const secret = (process.env.AUTH_SECRET || "").trim();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const claims = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (claims.exp && Math.floor(Date.now() / 1000) > claims.exp) return null;
    return claims;
  } catch {
    return null;
  }
}

export function getActorContext(event) {
  const headers = event?.headers || {};
  const lower = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );

  // 1. API Gateway JWT Authorizer claims (when Cognito JWT Authorizer is attached)
  const jwtClaims = event?.requestContext?.authorizer?.jwt?.claims;
  if (jwtClaims) {
    const groups = Array.isArray(jwtClaims["cognito:groups"])
      ? jwtClaims["cognito:groups"].map((g) => String(g).toLowerCase())
      : [];
    const role =
      String(jwtClaims["custom:role"] || "").toLowerCase() ||
      (groups.includes("admin")
        ? "admin"
        : groups.includes("coordinator")
        ? "coordinator"
        : "volunteer");
    const actorId = String(
      jwtClaims.name ||
        jwtClaims["cognito:username"] ||
        jwtClaims.email ||
        jwtClaims.sub ||
        ""
    );
    return { actorId, role, verified: true };
  }

  // 2. Signed HMAC Bearer token
  const auth = String(lower["authorization"] || "");
  if (auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    const verifiedClaims = verifyHmacSessionToken(token);
    if (verifiedClaims) {
      return {
        actorId: String(verifiedClaims.name || verifiedClaims.sub || ""),
        role: String(verifiedClaims.role || "volunteer").toLowerCase(),
        verified: true,
      };
    }
  }

  return {
    actorId: String(lower["x-actor-id"] || "").trim(),
    role: "",
    verified: false,
  };
}

export function withCors(fn) {
  return async (event, context) => {
    const res = await fn(event, context);
    if (res && typeof res === "object" && res.headers) {
      res.headers["Access-Control-Allow-Origin"] = resolveAllowedOrigin(event);
    }
    return res;
  };
}

export function json(statusCode, body, event = null) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": resolveAllowedOrigin(event),
      Vary: "Origin",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type,Authorization,X-Idempotency-Key,X-Actor-Id",
    },
    body: JSON.stringify(body),
  };
}

export function parseBody(event) {
  if (!event?.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
  return JSON.parse(raw);
}

export function isConditionalFailure(err) {
  if (!err || typeof err !== "object") return false;
  if (err.name === "ConditionalCheckFailedException") return true;
  if (err.name === "TransactionCanceledException") {
    return Boolean(
      err.CancellationReasons?.some((r) => r.Code === "ConditionalCheckFailed")
    );
  }
  return false;
}

export function buildLogItem({
  type,
  actor,
  reqId,
  hubId,
  message,
  timestamp = new Date().toISOString(),
  suffix = "",
}) {
  const day = timestamp.slice(0, 10);
  const rand = suffix || Math.random().toString(36).slice(2, 6);
  const sk = `TS#${timestamp}#${reqId || "sys"}#${rand}`;
  return {
    PK: `LOG#${day}`,
    SK: sk,
    entityType: "LOG",
    id: sk,
    type,
    actor: actor || "System",
    reqId,
    hubId,
    message,
    timestamp,
  };
}

export async function scanTable() {
  const items = [];
  let exclusiveStartKey;
  do {
    const res = await ddb.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    if (res.Items) items.push(...res.Items);
    exclusiveStartKey = res.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
}
