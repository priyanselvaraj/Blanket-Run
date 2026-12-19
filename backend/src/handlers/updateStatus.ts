import {
  DeleteCommand,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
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

interface UpdateStatusBody {
  id?: unknown;
  deliveryId?: unknown;
  status?: unknown;
  action?: unknown;
  quantity?: unknown;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  let body: UpdateStatusBody = {};
  if (event.body) {
    try {
      body = parseJsonBody<UpdateStatusBody>(event);
    } catch {
      return jsonResponse(400, { error: "Invalid JSON request body." });
    }
  }

  const rawId =
    body.deliveryId ?? body.id ?? event.queryStringParameters?.id;
  const deliveryId = typeof rawId === "string" ? rawId.trim() : "";

  if (!deliveryId) {
    return jsonResponse(400, { error: "deliveryId (or id) is required." });
  }

  const method = event.requestContext.http.method.toUpperCase();
  const requestedAction =
    typeof body.action === "string" ? body.action.toUpperCase() : "";
  const requestedStatus =
    typeof body.status === "string" ? body.status.toUpperCase() : "";
  const isCancel =
    method === "DELETE" ||
    requestedAction === "CANCEL" ||
    requestedStatus === "CANCELLED";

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

    const now = new Date().toISOString();

    // 1. Cancel an OPEN request
    if (isCancel) {
      if (delivery.status !== "OPEN") {
        return jsonResponse(409, {
          error: `Cannot cancel delivery in status '${delivery.status}'; only OPEN requests can be cancelled.`,
        });
      }

      try {
        await ddb.send(
          new DeleteCommand({
            TableName: DELIVERIES_TABLE,
            Key: { id: delivery.id },
            ConditionExpression: "#status = :open",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: { ":open": "OPEN" },
          })
        );
      } catch (err) {
        if (isConditionalCheckFailed(err)) {
          return jsonResponse(409, {
            error: "Cannot cancel request: status changed concurrently.",
          });
        }
        throw err;
      }

      return jsonResponse(200, {
        deletedId: delivery.id,
        status: "CANCELLED",
      });
    }

    // 2. Transition CLAIMED -> DELIVERED
    if (requestedStatus === "DELIVERED") {
      if (delivery.status !== "CLAIMED") {
        return jsonResponse(409, {
          error: `Invalid state transition from '${delivery.status}' to 'DELIVERED'.`,
        });
      }

      try {
        await ddb.send(
          new UpdateCommand({
            TableName: DELIVERIES_TABLE,
            Key: { id: delivery.id },
            UpdateExpression: "SET #status = :delivered, updatedAt = :now",
            ConditionExpression: "#status = :claimed",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":claimed": "CLAIMED",
              ":delivered": "DELIVERED",
              ":now": now,
            },
          })
        );
      } catch (err) {
        if (isConditionalCheckFailed(err)) {
          return jsonResponse(409, {
            error: "Delivery status changed concurrently before completion.",
          });
        }
        throw err;
      }

      return jsonResponse(200, {
        delivery: {
          ...delivery,
          status: "DELIVERED",
          updatedAt: now,
        },
      });
    }

    // Reject unsupported status transitions
    if (requestedStatus && requestedStatus !== delivery.status) {
      return jsonResponse(400, {
        error: `Unsupported status transition from '${delivery.status}' to '${requestedStatus}'.`,
      });
    }

    // 3. Edit quantity on an OPEN (or CLAIMED mid-route) delivery
    if (body.quantity !== undefined) {
      const newQty = Number(body.quantity);
      if (!Number.isInteger(newQty) || newQty <= 0) {
        return jsonResponse(400, {
          error: "quantity must be a positive integer greater than 0.",
        });
      }

      if (delivery.status === "DELIVERED") {
        return jsonResponse(400, {
          error: "Cannot edit quantity of a DELIVERED request.",
        });
      }

      if (delivery.status === "OPEN") {
        try {
          await ddb.send(
            new UpdateCommand({
              TableName: DELIVERIES_TABLE,
              Key: { id: delivery.id },
              UpdateExpression: "SET quantity = :qty, updatedAt = :now",
              ConditionExpression: "#status = :open",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":open": "OPEN",
                ":qty": newQty,
                ":now": now,
              },
            })
          );
        } catch (err) {
          if (isConditionalCheckFailed(err)) {
            return jsonResponse(409, {
              error: "Request was claimed concurrently before quantity update.",
            });
          }
          throw err;
        }

        return jsonResponse(200, {
          delivery: { ...delivery, quantity: newQty, updatedAt: now },
        });
      }

      // Mid-route adjustment on a CLAIMED delivery: adjust reserved stock atomically
      const stockField =
        delivery.itemType === "blankets"
          ? "blanketsAvailable"
          : "jacketsAvailable";
      const delta = newQty - delivery.quantity;

      try {
        await ddb.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Update: {
                  TableName: DELIVERIES_TABLE,
                  Key: { id: delivery.id },
                  UpdateExpression: "SET quantity = :newQty, updatedAt = :now",
                  ConditionExpression:
                    "#status = :claimed AND quantity = :oldQty",
                  ExpressionAttributeNames: { "#status": "status" },
                  ExpressionAttributeValues: {
                    ":claimed": "CLAIMED",
                    ":oldQty": delivery.quantity,
                    ":newQty": newQty,
                    ":now": now,
                  },
                },
              },
              {
                Update: {
                  TableName: COLLECTION_POINTS_TABLE,
                  Key: { id: delivery.collectionPointId },
                  UpdateExpression:
                    "SET #stock = #stock - :delta, updatedAt = :now",
                  ConditionExpression:
                    delta > 0 ? "#stock >= :delta" : "attribute_exists(id)",
                  ExpressionAttributeNames: { "#stock": stockField },
                  ExpressionAttributeValues: {
                    ":delta": delta,
                    ":now": now,
                  },
                },
              },
            ],
          })
        );
      } catch (err) {
        if (isTransactionCanceled(err) || isConditionalCheckFailed(err)) {
          return jsonResponse(409, {
            error:
              "Insufficient hub stock or concurrent status update prevented quantity change.",
          });
        }
        throw err;
      }

      return jsonResponse(200, {
        delivery: { ...delivery, quantity: newQty, updatedAt: now },
      });
    }

    return jsonResponse(400, {
      error:
        "Provide status ('DELIVERED' | 'CANCELLED'), action ('CANCEL'), or a positive integer quantity.",
    });
  } catch (error) {
    console.error("updateStatus handler error:", error);
    return jsonResponse(500, { error: "Failed to update delivery status." });
  }
};
