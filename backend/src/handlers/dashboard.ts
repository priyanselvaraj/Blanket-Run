import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import {
  COLLECTION_POINTS_TABLE,
  ddb,
  DELIVERIES_TABLE,
  jsonResponse,
} from "../lib/dynamo";
import type { CollectionPoint, Delivery } from "../types";

async function scanAll<T>(tableName: string): Promise<T[]> {
  const items: T[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const res = await ddb.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    if (res.Items) {
      items.push(...(res.Items as T[]));
    }
    exclusiveStartKey = res.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return items;
}

export const handler: APIGatewayProxyHandlerV2 = async () => {
  try {
    const [collectionPoints, deliveries] = await Promise.all([
      scanAll<CollectionPoint>(COLLECTION_POINTS_TABLE),
      scanAll<Delivery>(DELIVERIES_TABLE),
    ]);

    collectionPoints.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    deliveries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return jsonResponse(200, {
      collectionPoints,
      deliveries,
    });
  } catch (error) {
    console.error("dashboard handler error:", error);
    return jsonResponse(500, {
      error: "Failed to load dashboard data from DynamoDB",
    });
  }
};
