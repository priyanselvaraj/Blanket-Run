type LogLevel = "INFO" | "WARN" | "ERROR";

const REDACT_KEYS = new Set([
  "password",
  "passwordHash",
  "salt",
  "token",
  "authorization",
  "secret",
  "accessKeyId",
  "secretAccessKey",
]);

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACT_KEYS.has(key) || REDACT_KEYS.has(key.toLowerCase())) {
      clean[key] = "[REDACTED]";
    } else if (key === "email" && typeof value === "string") {
      const [local, domain] = value.split("@");
      clean[key] = domain ? `${local.slice(0, 2)}***@${domain}` : "[REDACTED]";
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export function logStructured(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: "blanket-run",
    event,
    ...sanitizeMeta(meta),
  };

  const line = JSON.stringify(payload);
  if (level === "ERROR") {
    console.error(line);
  } else if (level === "WARN") {
    console.warn(line);
  } else if (process.env.NODE_ENV !== "test") {
    console.info(line);
  }
}
