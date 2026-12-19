import { NextResponse } from "next/server";
import { ConflictError, NotFoundError, ValidationError } from "./errors";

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
  if (error instanceof NotFoundError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }

  console.error("Unhandled API error:", error);
  const message =
    error instanceof Error ? error.message : "Unexpected server error";
  return NextResponse.json(
    { error: message, code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
