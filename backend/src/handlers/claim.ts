import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import {
  COLLECTION_POINTS_TABLE,
  ddb,
  DELIVERIES_TABLE,
  isConditionalCheckFailed,
  isTransactionCanceled,
  jsonResponse,
  parseJsonBody,
} from "../lib/dynamo";
import type { Delivery } from "../types";

interface ClaimBody {
  id?: unknown;
  deliveryId?: unknown;
  volunteerName?: unknown;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  let body: ClaimBody;
  try {
    body = parseJsonBody<ClaimBody>(event);
  } catch {
    return jsonResponse(400, { error: "Invalid JSON request body." });
  }

  const rawId = body.deliveryId ?? body.id;
  const deliveryId = typeof rawId === "string" ? rawId.trim() : "";
  const volunteerName =
    typeof body.volunteerName === "string" ? body.volunteerName.trim() : "";

  if (!deliveryId) {
    return jsonResponse(400, { error: "deliveryId (or id) is required." });
  }
  if (!volunteerName) {
    return jsonResponse(400, { error: "volunteerName is required." });
  }

  try {
    const existingRes = await ddb.send(
      new GetCommand({
        TableName: DELIVERIES_TABLE,
        Key: { id: deliveryId },
      })
    );

    const delivery = existingRes.Item as Delivery | undefined;
    if (!delivery) {
      return jsonResponse(404, { error: "Delivery request not found." });
    }

    const stockField =
      delivery.itemType === "blankets"
        ? "blanketsAvailable"
        : "jacketsAvailable";
    const now = new Date().toISOString();

    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: DELIVERIES_TABLE,
              Key: { id: delivery.id },
              UpdateExpression:
                "SET #status = :claimed, volunteerName = :volunteer, updatedAt = :now",
              ConditionExpression: "#status = :open AND quantity = :qty",
              ExpressionAttributeNames: {
                "#status": "status",
              },
              ExpressionAttributeValues: {
                ":open": "OPEN",
                ":claimed": "CLAIMED",
                ":volunteer": volunteerName,
                ":qty": delivery.quantity,
                ":now": now,
              },
            },
          },
          {
            Update: {
              TableName: COLLECTION_POINTS_TABLE,
              Key: { id: delivery.collectionPointId },
              UpdateExpression:
                "SET #stock = #stock - :qty, updatedAt = :now",
              ConditionExpression: "#stock >= :qty",
              ExpressionAttributeNames: {
                "#stock": stockField,
              },
              ExpressionAttributeValues: {
                ":qty": delivery.quantity,
                ":now": now,
              },
            },
          },
        ],
      })
    );

    return jsonResponse(200, {
      delivery: {
        ...delivery,
        status: "CLAIMED",
        volunteerName,
        updatedAt: now,
      },
    });
  } catch (error) {
    if (isTransactionCanceled(error) || isConditionalCheckFailed(error)) {
      return jsonResponse(409, {
        error: "Already claimed by another volunteer — stock refreshed",
      });
    }
    console.error("claim handler error:", error);
    return jsonResponse(500, { error: "Failed to claim delivery pickup." });
  }
};
