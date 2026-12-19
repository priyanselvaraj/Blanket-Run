import { RateLimitError } from "./errors";

interface Bucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __blanketRunRateBuckets: Map<string, Bucket> | undefined;
}

function getBuckets(): Map<string, Bucket> {
  if (!globalThis.__blanketRunRateBuckets) {
    globalThis.__blanketRunRateBuckets = new Map();
  }
  return globalThis.__blanketRunRateBuckets;
}

export function enforceRateLimit(
  key: string,
  maxRequests = 20,
  windowMs = 60_000
): void {
  if (process.env.NODE_ENV === "test") return;

  const buckets = getBuckets();
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now > existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    throw new RateLimitError(
      "Too many authentication attempts. Please wait 60 seconds and try again."
    );
  }
}

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "127.0.0.1";
}
