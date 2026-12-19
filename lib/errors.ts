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

export class NotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = "NOT_FOUND";

  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}
