import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import {
  buildLogItem,
  ddb,
  getActorContext,
  isConditionalFailure,
  json,
  parseBody,
  TABLE_NAME,
  withCors,
} from "./_dynamo.mjs";

export const handler = withCors(async (event) => {
  const reqId = event?.pathParameters?.reqId;
  if (!reqId) {
    return json(400, { error: "Missing reqId path parameter." });
  }

  let body = {};
  if (event?.body) {
    try {
      body = parseBody(event);
    } catch {
      return json(400, { error: "Invalid JSON request body." });
    }
  }

  const actorCtx = getActorContext(event);
  if (process.env.REQUIRE_VERIFIED_AUTH === "true" && !actorCtx.verified) {
    return json(401, { error: "Authentication required." });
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
  if (reqItem.status !== "CLAIMED") {
    return json(409, { error: "Only CLAIMED pickups can be cancelled." });
  }

  const actorName = String(
    actorCtx.actorId || body.actorName || reqItem.claimedBy || ""
  ).trim();
  const isPrivileged =
    actorCtx.role === "coordinator" || actorCtx.role === "admin";
  if (!isPrivileged && reqItem.claimedBy !== actorName) {
    return json(403, {
      error: `Only ${reqItem.claimedBy} or a coordinator can cancel this claim.`,
    });
  }

  const blankets = Number(reqItem.blanketsNeeded ?? 0);
  const jackets = Number(reqItem.jacketsNeeded ?? 0);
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
                "SET #status = :open, claimedBy = :nullVal, claimedAt = :nullVal, GSI1PK = :gsiOpen, updatedAt = :now, version = version + :one",
              ConditionExpression: "attribute_exists(PK) AND #status = :claimed",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":claimed": "CLAIMED",
                ":open": "OPEN",
                ":nullVal": null,
                ":gsiOpen": "STATUS#OPEN",
                ":now": now,
                ":one": 1,
              },
            },
          },
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `HUB#${reqItem.hubId}`, SK: "META" },
              UpdateExpression:
                "SET blanketsQty = blanketsQty + :b, jacketsQty = jacketsQty + :j, updatedAt = :now",
              ConditionExpression: "attribute_exists(PK)",
              ExpressionAttributeValues: {
                ":b": blankets,
                ":j": jackets,
                ":now": now,
              },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                type: "CLAIM_CANCELLED",
                actor: actorName || reqItem.claimedBy,
                reqId,
                hubId: reqItem.hubId,
                message: `${actorName || reqItem.claimedBy} released claim on ${reqItem.quantity} ${reqItem.itemType} for ${reqItem.shelterName}`,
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
        status: "OPEN",
        claimedBy: null,
        claimedAt: null,
        GSI1PK: "STATUS#OPEN",
        updatedAt: now,
        version: (reqItem.version || 1) + 1,
      },
    });
  } catch (err) {
    if (isConditionalFailure(err)) {
      return json(409, { error: "Claim status changed concurrently." });
    }
    return json(500, { error: "Failed to cancel claim." });
  }
});
