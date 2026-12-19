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

export const handler = withCors(async (event) => {
  const reqId = event?.pathParameters?.reqId;
  if (!reqId) {
    return json(400, { error: "Missing reqId path parameter." });
  }

  const actorCtx = getActorContext(event);
  if (process.env.REQUIRE_VERIFIED_AUTH === "true" && !actorCtx.verified) {
    return json(401, { error: "Authentication required." });
  }

  let body = {};
  if (event?.body) {
    try {
      body = parseBody(event);
    } catch {
      return json(400, { error: "Invalid JSON request body." });
    }
  }

  const reqRes = await ddb.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: `REQ#${reqId}`, SK: "META" },
    })
  );
  const reqItem = reqRes.Item;
  if (!reqItem) {
    return json(404, { error: `Request '${reqId}' not found.` });
  }

  const isPrivileged =
    actorCtx.role === "coordinator" || actorCtx.role === "admin";
  const claimedBy =
    actorCtx.verified && !isPrivileged
      ? actorCtx.actorId
      : String(
          body.claimedBy ||
            body.volunteerId ||
            reqItem.claimedBy ||
            actorCtx.actorId ||
            ""
        ).trim();
  if (!claimedBy) {
    return json(400, {
      error: "claimedBy (or volunteerId) is required to mark delivered.",
    });
  }

  const now = new Date().toISOString();

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `REQ#${reqId}`, SK: "META" },
              UpdateExpression:
                "SET #status = :delivered, deliveredAt = :now, GSI1PK = :gsiDelivered, updatedAt = :now, version = version + :one",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :claimed AND claimedBy = :claimedBy",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":claimed": "CLAIMED",
                ":delivered": "DELIVERED",
                ":claimedBy": claimedBy,
                ":gsiDelivered": "STATUS#DELIVERED",
                ":now": now,
                ":one": 1,
              },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                type: "DELIVERED",
                actor: claimedBy,
                reqId,
                hubId: reqItem.hubId,
                message: `${claimedBy} delivered ${reqItem.quantity} ${reqItem.itemType} to ${reqItem.shelterName}`,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );

    return json(200, {
      request: {
        ...reqItem,
        status: "DELIVERED",
        deliveredAt: now,
        GSI1PK: "STATUS#DELIVERED",
        updatedAt: now,
        version: (reqItem.version || 1) + 1,
      },
    });
  } catch (err) {
    if (isConditionalFailure(err)) {
      const latestRes = await ddb.send(
        new GetCommand({
          TableName: TABLE_NAME,
          Key: { PK: `REQ#${reqId}`, SK: "META" },
        })
      );
      const latest = latestRes.Item || reqItem;
      return json(409, {
        error: "DELIVER_CONFLICT",
        message:
          latest.status !== "CLAIMED"
            ? `Cannot mark delivered: request status is ${latest.status}.`
            : `Only claiming volunteer (${latest.claimedBy}) can complete this delivery.`,
        status: latest.status,
        claimedBy: latest.claimedBy || null,
      });
    }
    logLambda("ERROR", "deliverRequest_failed", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return json(500, { error: "Failed to complete delivery." });
  }
});
