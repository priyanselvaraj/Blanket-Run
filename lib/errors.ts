import type { AppStateSnapshot } from "./types";

export interface ConflictDetails {
  code?: string;
  claimedBy?: string | null;
  claimedAt?: string | null;
  hubStockInsufficient?: boolean;
}

export class ConflictError extends Error {
  readonly statusCode = 409;
  readonly code: string;
  readonly snapshot?: AppStateSnapshot;
  readonly claimedBy?: string | null;
  readonly claimedAt?: string | null;
  readonly hubStockInsufficient?: boolean;

  constructor(
    message: string,
    snapshot?: AppStateSnapshot,
    details?: ConflictDetails
  ) {
    super(message);
    this.name = "ConflictError";
    this.snapshot = snapshot;
    this.code = details?.code ?? "CLAIM_CONFLICT";
    this.claimedBy = details?.claimedBy ?? null;
    this.claimedAt = details?.claimedAt ?? null;
    this.hubStockInsufficient = details?.hubStockInsufficient ?? false;
  }
}

export class ValidationError extends Error {
  readonly statusCode = 400;
  readonly code = "VALIDATION_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class UnauthorizedError extends Error {
  readonly statusCode = 401;
  readonly code = "UNAUTHORIZED";

  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly statusCode = 403;
  readonly code = "FORBIDDEN";

  constructor(message = "Insufficient permissions for this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = "NOT_FOUND";

  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class RateLimitError extends Error {
  readonly statusCode = 429;
  readonly code = "RATE_LIMITED";

  constructor(message = "Too many requests. Please wait a moment and try again.") {
    super(message);
    this.name = "RateLimitError";
  }
}

export class ConfigError extends Error {
  readonly statusCode = 503;
  readonly code = "AWS_CONFIG_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}
