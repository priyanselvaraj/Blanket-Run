import { randomUUID } from "node:crypto";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import {
  buildLogItem,
  ddb,
  getActorContext,
  isConditionalFailure,
  json,
  logLambda,
  parseBody,
  TABLE_NAME,
  withCors,
} from "./_dynamo.mjs";

function normalizeNeeds(body) {
  let blanketsNeeded =
    body.blanketsNeeded !== undefined ? Number(body.blanketsNeeded) : undefined;
  let jacketsNeeded =
    body.jacketsNeeded !== undefined ? Number(body.jacketsNeeded) : undefined;

  // Also support { itemType, quantity } payload from UI
  if (blanketsNeeded === undefined && jacketsNeeded === undefined && body.quantity !== undefined) {
    const qty = Number(body.quantity);
    if (body.itemType === "jackets") {
      blanketsNeeded = 0;
      jacketsNeeded = qty;
    } else {
      blanketsNeeded = qty;
      jacketsNeeded = 0;
    }
  }

  return {
    blanketsNeeded: blanketsNeeded ?? 0,
    jacketsNeeded: jacketsNeeded ?? 0,
  };
}

export const handler = withCors(async (event) => {
  const method = event?.requestContext?.http?.method?.toUpperCase() || "POST";
  const pathReqId = event?.pathParameters?.reqId;
  const actorCtx = getActorContext(event);

  if (process.env.REQUIRE_VERIFIED_AUTH === "true") {
    if (!actorCtx.verified) {
      return json(401, { error: "Authentication required." });
    }
    if (actorCtx.role !== "coordinator" && actorCtx.role !== "admin") {
      return json(403, {
        error: "COORDINATOR_ROLE_REQUIRED",
        message: "Coordinator or Admin role required to create, edit, or cancel requests.",
      });
    }
  } else if (actorCtx.verified && actorCtx.role === "volunteer") {
    return json(403, {
      error: "COORDINATOR_ROLE_REQUIRED",
      message: "Switch to Coordinator role to create, edit, or cancel requests.",
    });
  }

  // Handle DELETE /requests/{reqId} for cancelling OPEN requests
  if (method === "DELETE" && pathReqId) {
    const existingRes = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${pathReqId}`, SK: "META" },
      })
    );
    const existing = existingRes.Item;
    if (!existing) {
      return json(404, { error: "Request not found." });
    }
    const now = new Date().toISOString();
    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Delete: {
                TableName: TABLE_NAME,
                Key: { PK: `REQ#${pathReqId}`, SK: "META" },
                ConditionExpression: "attribute_exists(PK) AND #status = :open",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: { ":open": "OPEN" },
              },
            },
            {
              Put: {
                TableName: TABLE_NAME,
                Item: buildLogItem({
                  type: "REQUEST_CANCELLED",
                  actor:
                    actorCtx.actorId ||
                    event?.queryStringParameters?.actor ||
                    "Shelter Coordinator",
                  reqId: pathReqId,
                  hubId: existing.hubId,
                  message: `Cancelled open request for ${existing.quantity} ${existing.itemType} to ${existing.shelterName}`,
                  timestamp: now,
                }),
              },
            },
          ],
        })
      );
      return json(200, { deletedReqId: pathReqId, status: "CANCELLED" });
    } catch (err) {
      if (isConditionalFailure(err)) {
        return json(409, {
          error: "CANCEL_CONFLICT",
          message: "Cannot cancel request — it was already claimed.",
        });
      }
      logLambda("ERROR", "deleteRequest_failed", {
        message: err instanceof Error ? err.message : "unknown",
      });
      return json(500, { error: "Failed to cancel request." });
    }
  }

  let body;
  try {
    body = parseBody(event);
  } catch {
    return json(400, { error: "Invalid JSON request body." });
  }

  const reqId = (body.reqId || body.id || "").toString().trim();
  const hubId = (body.hubId || body.collectionPointId || "").toString().trim();
  const shelterName =
    body.shelterName !== undefined ? String(body.shelterName).trim() : undefined;
  const actor = String(
    body.coordinatorName || body.actor || actorCtx.actorId || "Shelter Coordinator"
  ).trim();
  const now = new Date().toISOString();

  // CREATE new request
  if (!reqId) {
    if (!shelterName) {
      return json(400, { error: "shelterName is required." });
    }
    if (!hubId) {
      return json(400, { error: "hubId is required." });
    }
    const { blanketsNeeded, jacketsNeeded } = normalizeNeeds(body);
    if (
      !Number.isInteger(blanketsNeeded) ||
      !Number.isInteger(jacketsNeeded) ||
      blanketsNeeded < 0 ||
      jacketsNeeded < 0 ||
      blanketsNeeded + jacketsNeeded <= 0
    ) {
      return json(400, {
        error: "blanketsNeeded / jacketsNeeded must be non-negative integers totaling > 0.",
      });
    }

    const hubRes = await ddb.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `HUB#${hubId}`, SK: "META" },
      })
    );
    const hub = hubRes.Item;
    if (!hub) {
      return json(404, { error: `Hub '${hubId}' not found.` });
    }
    if (blanketsNeeded > hub.blanketsQty || jacketsNeeded > hub.jacketsQty) {
      return json(400, {
        error: `Requested (${blanketsNeeded} blankets, ${jacketsNeeded} jackets) exceeds ${hub.name} stock (${hub.blanketsQty} blankets, ${hub.jacketsQty} jackets).`,
      });
    }

    const newReqId = `del-${randomUUID().slice(0, 8)}`;
    const itemType = blanketsNeeded >= jacketsNeeded ? "blankets" : "jackets";
    const quantity = blanketsNeeded + jacketsNeeded;

    const item = {
      PK: `REQ#${newReqId}`,
      SK: "META",
      entityType: "REQ",
      reqId: newReqId,
      hubId: hub.hubId,
      hubName: hub.name,
      shelterName,
      blanketsNeeded,
      jacketsNeeded,
      itemType,
      quantity,
      status: "OPEN",
      claimedBy: null,
      claimedAt: null,
      deliveredAt: null,
      idempotencyKey: null,
      version: 1,
      GSI1PK: "STATUS#OPEN",
      GSI1SK: `${now}#${newReqId}`,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: TABLE_NAME,
                Item: item,
                ConditionExpression: "attribute_not_exists(PK)",
              },
            },
            {
              Put: {
                TableName: TABLE_NAME,
                Item: buildLogItem({
                  type: "REQUEST_POSTED",
                  actor,
                  reqId: newReqId,
                  hubId: hub.hubId,
                  message: `Urgent request posted: ${quantity} ${itemType} from ${hub.name} for ${shelterName}`,
                  timestamp: now,
                }),
              },
            },
          ],
        })
      );
      return json(201, { request: item });
    } catch (err) {
      logLambda("ERROR", "createRequest_failed", {
        message: err instanceof Error ? err.message : "unknown",
      });
      return json(500, { error: "Failed to create request." });
    }
  }

  // UPDATE existing request mid-route using conditional write on version
  const existingRes = await ddb.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: `REQ#${reqId}`, SK: "META" },
    })
  );
  const existing = existingRes.Item;
  if (!existing) {
    return json(404, { error: "Request not found." });
  }
  if (existing.status === "DELIVERED") {
    return json(400, { error: "Completed deliveries cannot be edited." });
  }

  const expectedVersion =
    body.version !== undefined ? Number(body.version) : existing.version;
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    return json(400, { error: "Valid version number is required for updates." });
  }

  const targetHubId = hubId || existing.hubId;
  const targetHubRes = await ddb.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: `HUB#${targetHubId}`, SK: "META" },
    })
  );
  if (!targetHubRes.Item) {
    return json(404, { error: `Hub '${targetHubId}' not found.` });
  }
  const targetHub = targetHubRes.Item;
  const targetHubName = targetHub.name;

  let newBlankets = existing.blanketsNeeded ?? 0;
  let newJackets = existing.jacketsNeeded ?? 0;
  if (
    body.blanketsNeeded !== undefined ||
    body.jacketsNeeded !== undefined ||
    body.quantity !== undefined
  ) {
    const parsed = normalizeNeeds({
      ...body,
      itemType: body.itemType || existing.itemType,
    });
    if (body.blanketsNeeded !== undefined || body.quantity !== undefined) {
      newBlankets = parsed.blanketsNeeded;
    }
    if (body.jacketsNeeded !== undefined || body.quantity !== undefined) {
      newJackets = parsed.jacketsNeeded;
    }
  }

  if (
    !Number.isInteger(newBlankets) ||
    !Number.isInteger(newJackets) ||
    newBlankets < 0 ||
    newJackets < 0 ||
    newBlankets + newJackets <= 0
  ) {
    return json(400, {
      error: "blanketsNeeded / jacketsNeeded must be non-negative integers totaling > 0.",
    });
  }

  const nextShelterName =
    shelterName !== undefined && shelterName.length > 0
      ? shelterName
      : existing.shelterName;
  const nextItemType =
    newBlankets > 0 && newJackets === 0
      ? "blankets"
      : newJackets > 0 && newBlankets === 0
      ? "jackets"
      : existing.itemType;
  const nextQuantity = newBlankets + newJackets;

  if (
    existing.status === "OPEN" &&
    (newBlankets > targetHub.blanketsQty || newJackets > targetHub.jacketsQty)
  ) {
    return json(400, {
      error: `Cannot set need to ${nextQuantity}; ${targetHubName} only has ${targetHub.blanketsQty} blankets and ${targetHub.jacketsQty} jackets available.`,
    });
  }

  const transactItems = [
    {
      Update: {
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${reqId}`, SK: "META" },
        UpdateExpression:
          "SET hubId = :hubId, hubName = :hubName, shelterName = :shelter, blanketsNeeded = :b, jacketsNeeded = :j, itemType = :itemType, quantity = :qty, updatedAt = :now, version = version + :one",
        ConditionExpression:
          "attribute_exists(PK) AND version = :expectedVersion AND #status <> :delivered",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":hubId": targetHubId,
          ":hubName": targetHubName,
          ":shelter": nextShelterName,
          ":b": newBlankets,
          ":j": newJackets,
          ":itemType": nextItemType,
          ":qty": nextQuantity,
          ":now": now,
          ":one": 1,
          ":expectedVersion": expectedVersion,
          ":delivered": "DELIVERED",
        },
      },
    },
    {
      Put: {
        TableName: TABLE_NAME,
        Item: buildLogItem({
          type: "REQUEST_UPDATED",
          actor,
          reqId,
          hubId: targetHubId,
          message: `Updated ${nextShelterName} (${existing.status.toLowerCase()}): ${existing.quantity} → ${nextQuantity} ${nextItemType} (hub: ${targetHubName})`,
          timestamp: now,
        }),
      },
    },
  ];

  // If already CLAIMED, adjust hub inventory atomically mid-route
  if (existing.status === "CLAIMED") {
    const oldB = existing.blanketsNeeded ?? 0;
    const oldJ = existing.jacketsNeeded ?? 0;

    if (targetHubId === existing.hubId) {
      const bDelta = newBlankets - oldB;
      const jDelta = newJackets - oldJ;
      if (bDelta !== 0 || jDelta !== 0) {
        transactItems.push({
          Update: {
            TableName: TABLE_NAME,
            Key: { PK: `HUB#${targetHubId}`, SK: "META" },
            UpdateExpression:
              "SET blanketsQty = blanketsQty - :bDelta, jacketsQty = jacketsQty - :jDelta, updatedAt = :now",
            ConditionExpression:
              "attribute_exists(PK) AND blanketsQty >= :bMin AND jacketsQty >= :jMin",
            ExpressionAttributeValues: {
              ":bDelta": bDelta,
              ":jDelta": jDelta,
              ":bMin": Math.max(0, bDelta),
              ":jMin": Math.max(0, jDelta),
              ":now": now,
            },
          },
        });
      }
    } else {
      // Mid-route hub switch while CLAIMED: refund old hub, deduct new hub
      transactItems.push(
        {
          Update: {
            TableName: TABLE_NAME,
            Key: { PK: `HUB#${existing.hubId}`, SK: "META" },
            UpdateExpression:
              "SET blanketsQty = blanketsQty + :oldB, jacketsQty = jacketsQty + :oldJ, updatedAt = :now",
            ConditionExpression: "attribute_exists(PK)",
            ExpressionAttributeValues: {
              ":oldB": oldB,
              ":oldJ": oldJ,
              ":now": now,
            },
          },
        },
        {
          Update: {
            TableName: TABLE_NAME,
            Key: { PK: `HUB#${targetHubId}`, SK: "META" },
            UpdateExpression:
              "SET blanketsQty = blanketsQty - :newB, jacketsQty = jacketsQty - :newJ, updatedAt = :now",
            ConditionExpression:
              "attribute_exists(PK) AND blanketsQty >= :newB AND jacketsQty >= :newJ",
            ExpressionAttributeValues: {
              ":newB": newBlankets,
              ":newJ": newJackets,
              ":now": now,
            },
          },
        }
      );
    }
  }

  try {
    await ddb.send(new TransactWriteCommand({ TransactItems: transactItems }));
    return json(200, {
      request: {
        ...existing,
        hubId: targetHubId,
        hubName: targetHubName,
        shelterName: nextShelterName,
        blanketsNeeded: newBlankets,
        jacketsNeeded: newJackets,
        itemType: nextItemType,
        quantity: nextQuantity,
        updatedAt: now,
        version: existing.version + 1,
      },
    });
  } catch (err) {
    if (isConditionalFailure(err)) {
      return json(409, {
        error: "VERSION_CONFLICT",
        message: "Request version or hub stock changed concurrently — refreshed.",
      });
    }
    logLambda("ERROR", "updateRequest_failed", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return json(500, { error: "Failed to update request." });
  }
});
