import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import {
  COLLECTION_POINTS_TABLE,
  ddb,
  DELIVERIES_TABLE,
  jsonResponse,
  parseJsonBody,
} from "../lib/dynamo";
import type { CollectionPoint, Delivery, ItemType } from "../types";

interface CreateRequestBody {
  shelterName?: unknown;
  collectionPointId?: unknown;
  itemType?: unknown;
  quantity?: unknown;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  let body: CreateRequestBody;
  try {
    body = parseJsonBody<CreateRequestBody>(event);
  } catch {
    return jsonResponse(400, { error: "Invalid JSON request body." });
  }

  const shelterName =
    typeof body.shelterName === "string" ? body.shelterName.trim() : "";
  const collectionPointId =
    typeof body.collectionPointId === "string"
      ? body.collectionPointId.trim()
      : "";
  const itemType = body.itemType as ItemType;
  const quantity = Number(body.quantity);

  if (!shelterName) {
    return jsonResponse(400, { error: "shelterName is required." });
  }
  if (!collectionPointId) {
    return jsonResponse(400, { error: "collectionPointId is required." });
  }
  if (itemType !== "blankets" && itemType !== "jackets") {
    return jsonResponse(400, {
      error: "itemType must be 'blankets' or 'jackets'.",
    });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return jsonResponse(400, {
      error: "quantity must be a positive integer greater than 0.",
    });
  }

  try {
    const cpResult = await ddb.send(
      new GetCommand({
        TableName: COLLECTION_POINTS_TABLE,
        Key: { id: collectionPointId },
      })
    );

    const collectionPoint = cpResult.Item as CollectionPoint | undefined;
    if (!collectionPoint) {
      return jsonResponse(404, {
        error: `Collection point '${collectionPointId}' not found.`,
      });
    }

    const now = new Date().toISOString();
    const delivery: Delivery = {
      id: `del-${randomUUID().slice(0, 8)}`,
      collectionPointId: collectionPoint.id,
      collectionPointName: collectionPoint.name,
      shelterName,
      itemType,
      quantity,
      volunteerName: null,
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
    };

    await ddb.send(
      new PutCommand({
        TableName: DELIVERIES_TABLE,
        Item: delivery,
        ConditionExpression: "attribute_not_exists(id)",
      })
    );

    return jsonResponse(201, { delivery });
  } catch (error) {
    console.error("createRequest handler error:", error);
    return jsonResponse(500, {
      error: "Failed to create shelter delivery request.",
    });
  }
};
