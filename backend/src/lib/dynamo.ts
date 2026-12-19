import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";

export const AWS_REGION = process.env.AWS_REGION || "ap-south-1";
export const COLLECTION_POINTS_TABLE =
  process.env.COLLECTION_POINTS_TABLE || "CollectionPoints";
export const DELIVERIES_TABLE =
  process.env.DELIVERIES_TABLE || "Deliveries";

const rawClient = new DynamoDBClient({ region: AWS_REGION });

export const ddb = DynamoDBDocumentClient.from(rawClient, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

export function jsonResponse(
  statusCode: number,
  body: unknown
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

export function parseJsonBody<T>(event: APIGatewayProxyEventV2): T {
  if (!event.body) {
    return {} as T;
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
  return JSON.parse(raw) as T;
}

export function isTransactionCanceled(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "TransactionCanceledException";
}

export function isConditionalCheckFailed(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    name?: string;
    CancellationReasons?: Array<{ Code?: string }>;
  };
  if (e.name === "ConditionalCheckFailedException") return true;
  if (e.name === "TransactionCanceledException") {
    return Boolean(
      e.CancellationReasons?.some((r) => r.Code === "ConditionalCheckFailed")
    );
  }
  return false;
}
