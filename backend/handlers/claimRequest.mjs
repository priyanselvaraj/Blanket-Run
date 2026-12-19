import {
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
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

  let body;
  try {
    body = parseBody(event);
  } catch {
    return json(400, { error: "Invalid JSON request body." });
  }

  const isPrivileged =
    actorCtx.role === "coordinator" || actorCtx.role === "admin";
  const volunteerId =
    process.env.REQUIRE_VERIFIED_AUTH === "true" && !isPrivileged
      ? actorCtx.actorId
      : String(
          body.volunteerId || body.volunteerName || actorCtx.actorId || ""
        ).trim();
  const idempotencyKey =
    (body.idempotencyKey ||
      event?.headers?.["x-idempotency-key"] ||
      event?.headers?.["X-Idempotency-Key"] ||
      "")?.toString().trim() || null;

  if (!volunteerId) {
    return json(400, { error: "volunteerId is required to claim a pickup." });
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

  // Idempotent replay with same key & volunteer
  if (
    idempotencyKey &&
    reqItem.status === "CLAIMED" &&
    reqItem.idempotencyKey === idempotencyKey &&
    reqItem.claimedBy === volunteerId
  ) {
    return json(200, { request: reqItem, idempotentReplay: true });
  }

  const blanketsNeeded = Number(reqItem.blanketsNeeded ?? 0);
  const jacketsNeeded = Number(reqItem.jacketsNeeded ?? 0);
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
                "SET #status = :claimed, claimedBy = :volunteerId, claimedAt = :now, idempotencyKey = :idemKey, GSI1PK = :gsiClaimed, updatedAt = :now, version = version + :one",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :open",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":open": "OPEN",
                ":claimed": "CLAIMED",
                ":volunteerId": volunteerId,
                ":now": now,
                ":idemKey": idempotencyKey,
                ":gsiClaimed": "STATUS#CLAIMED",
                ":one": 1,
              },
            },
          },
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `HUB#${reqItem.hubId}`, SK: "META" },
              UpdateExpression:
                "SET blanketsQty = blanketsQty - :b, jacketsQty = jacketsQty - :j, updatedAt = :now",
              ConditionExpression:
                "attribute_exists(PK) AND blanketsQty >= :b AND jacketsQty >= :j",
              ExpressionAttributeValues: {
                ":b": blanketsNeeded,
                ":j": jacketsNeeded,
                ":now": now,
              },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                type: "CLAIMED",
                actor: volunteerId,
                reqId,
                hubId: reqItem.hubId,
                message: `${volunteerId} claimed ${reqItem.quantity} ${reqItem.itemType} from ${reqItem.hubName} for ${reqItem.shelterName}`,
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
        status: "CLAIMED",
        claimedBy: volunteerId,
        claimedAt: now,
        idempotencyKey,
        GSI1PK: "STATUS#CLAIMED",
        updatedAt: now,
        version: (reqItem.version || 1) + 1,
      },
    });
  } catch (err) {
    if (isConditionalFailure(err)) {
      const [latestReqRes, latestHubRes] = await Promise.all([
        ddb.send(
          new GetCommand({
            TableName: TABLE_NAME,
            Key: { PK: `REQ#${reqId}`, SK: "META" },
          })
        ),
        ddb.send(
          new GetCommand({
            TableName: TABLE_NAME,
            Key: { PK: `HUB#${reqItem.hubId}`, SK: "META" },
          })
        ),
      ]);

      const latestReq = latestReqRes.Item || reqItem;
      const latestHub = latestHubRes.Item;
      const hubReasonFailed =
        err?.CancellationReasons?.[1]?.Code === "ConditionalCheckFailed";
      const hubStockInsufficient = Boolean(
        hubReasonFailed ||
          (latestHub &&
            (latestHub.blanketsQty < blanketsNeeded ||
              latestHub.jacketsQty < jacketsNeeded))
      );

      const conflictMsg = latestReq.claimedBy
        ? `Blocked by atomic lock — already claimed by ${latestReq.claimedBy}`
        : `Blocked by atomic lock — insufficient stock at ${reqItem.hubName}`;

      try {
        await ddb.send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item: buildLogItem({
              type: "CONFLICT_BLOCKED",
              actor: volunteerId,
              reqId,
              hubId: reqItem.hubId,
              message: `${volunteerId}: ${conflictMsg} (${reqItem.shelterName})`,
              timestamp: now,
            }),
          })
        );
      } catch (logErr) {
        logLambda("WARN", "conflict_log_append_failed", {
          message: logErr instanceof Error ? logErr.message : "unknown",
        });
      }

      return json(409, {
        error: "CLAIM_CONFLICT",
        claimedBy: latestReq.claimedBy || null,
        claimedAt: latestReq.claimedAt || null,
        hubStockInsufficient,
      });
    }

    logLambda("ERROR", "claimRequest_failed", {
      message: err instanceof Error ? err.message : "unknown",
    });
    return json(500, { error: "Failed to claim request." });
  }
});
