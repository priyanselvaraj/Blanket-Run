import { NextResponse } from "next/server";
import {
  ConfigError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from "./errors";
import { logStructured } from "./logger";

export function handleApiError(error: unknown) {
  if (error instanceof ConflictError) {
    return NextResponse.json(
      {
        error: error.code,
        message: error.message,
        claimedBy: error.claimedBy ?? null,
        claimedAt: error.claimedAt ?? null,
        hubStockInsufficient: error.hubStockInsufficient ?? false,
        state: error.snapshot,
      },
      { status: error.statusCode }
    );
  }
  if (error instanceof ValidationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof UnauthorizedError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof ForbiddenError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof RateLimitError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof ConfigError) {
    logStructured("ERROR", "aws_configuration_error", {
      message: error.message,
    });
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }

  const errMsg =
    error instanceof Error ? error.message : "Unexpected server error";
  logStructured("ERROR", "unhandled_api_error", { message: errMsg });

  // Never leak stack traces or internal infrastructure details
  return NextResponse.json(
    { error: "An internal server error occurred.", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
