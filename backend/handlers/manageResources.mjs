import { randomUUID } from "node:crypto";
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
  const path = event?.rawPath || "";
  const method = event?.requestContext?.http?.method?.toUpperCase() || "POST";
  const actorCtx = getActorContext(event);

  if (process.env.REQUIRE_VERIFIED_AUTH === "true") {
    if (!actorCtx.verified) {
      return json(401, { error: "Authentication required." });
    }
    if (actorCtx.role !== "coordinator" && actorCtx.role !== "admin") {
      return json(403, { error: "Coordinator or Admin role required." });
    }
  } else if (actorCtx.verified && actorCtx.role === "volunteer") {
    return json(403, { error: "Coordinator or Admin role required." });
  }

  let body;
  try {
    body = parseBody(event);
  } catch {
    return json(400, { error: "Invalid JSON request body." });
  }

  const actor = actorCtx.actorId || "Shelter Coordinator";
  const now = new Date().toISOString();

  // Shelters create / update
  if (path.startsWith("/shelters")) {
    const shelterId = event?.pathParameters?.id;
    if (method === "PATCH" && shelterId) {
      const existing = await ddb.send(
        new GetCommand({
          TableName: TABLE_NAME,
          Key: { PK: `SHELTER#${shelterId}`, SK: "META" },
        })
      );
      if (!existing.Item) {
        return json(404, { error: "Shelter not found." });
      }
      const nextName = String(body.name || existing.Item.name).trim();
      const nextAddr = String(body.address || existing.Item.address).trim();
      const nextArea = String(body.area || existing.Item.area).trim();
      const nextCap =
        body.capacity !== undefined
          ? Number(body.capacity)
          : Number(existing.Item.capacity);
      if (!nextName || !nextAddr || !nextArea || !Number.isInteger(nextCap) || nextCap < 1) {
        return json(400, { error: "Invalid shelter fields." });
      }

      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: TABLE_NAME,
                Key: { PK: `SHELTER#${shelterId}`, SK: "META" },
                UpdateExpression:
                  "SET #name = :name, address = :addr, area = :area, capacity = :cap, updatedAt = :now",
                ConditionExpression: "attribute_exists(PK)",
                ExpressionAttributeNames: { "#name": "name" },
                ExpressionAttributeValues: {
                  ":name": nextName,
                  ":addr": nextAddr,
                  ":area": nextArea,
                  ":cap": nextCap,
                  ":now": now,
                },
              },
            },
            {
              Put: {
                TableName: TABLE_NAME,
                Item: buildLogItem({
                  type: "SHELTER_UPDATED",
                  actor,
                  message: `Updated shelter details for ${nextName}`,
                  timestamp: now,
                }),
              },
            },
          ],
        })
      );
      return json(200, { ok: true, shelterId });
    }

    const name = String(body.name || "").trim();
    const address = String(body.address || "").trim();
    const area = String(body.area || "").trim();
    const capacity = Number(body.capacity);
    if (!name || !address || !area || !Number.isInteger(capacity) || capacity < 1) {
      return json(400, { error: "Valid name, address, area, and capacity > 0 required." });
    }

    const newId = `sh-${randomUUID().slice(0, 8)}`;
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: TABLE_NAME,
              Item: {
                PK: `SHELTER#${newId}`,
                SK: "META",
                entityType: "SHELTER",
                shelterId: newId,
                name,
                address,
                area,
                capacity,
                notes: body.notes ? String(body.notes).trim() : undefined,
                lat:
                  typeof body.lat === "number" && Number.isFinite(body.lat)
                    ? body.lat
                    : undefined,
                lng:
                  typeof body.lng === "number" && Number.isFinite(body.lng)
                    ? body.lng
                    : undefined,
                createdAt: now,
                updatedAt: now,
              },
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                type: "SHELTER_REGISTERED",
                actor,
                message: `Registered shelter: ${name} (${area}, capacity ${capacity})`,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
    return json(201, { ok: true, shelterId: newId });
  }

  // Inventory adjustment
  if (path === "/inventory") {
    const hubId = String(body.collectionPointId || body.hubId || "").trim();
    const bDelta = Number(body.blanketsDelta || 0);
    const jDelta = Number(body.jacketsDelta || 0);
    if (!hubId || !Number.isInteger(bDelta) || !Number.isInteger(jDelta) || (bDelta === 0 && jDelta === 0)) {
      return json(400, { error: "Valid hubId and non-zero integer deltas required." });
    }

    const hubRes = await ddb.send(
      new GetCommand({ TableName: TABLE_NAME, Key: { PK: `HUB#${hubId}`, SK: "META" } })
    );
    if (!hubRes.Item) return json(404, { error: "Hub not found." });

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: TABLE_NAME,
                Key: { PK: `HUB#${hubId}`, SK: "META" },
                UpdateExpression:
                  "SET blanketsQty = blanketsQty + :b, jacketsQty = jacketsQty + :j, updatedAt = :now",
                ConditionExpression:
                  "attribute_exists(PK) AND blanketsQty >= :bMin AND jacketsQty >= :jMin",
                ExpressionAttributeValues: {
                  ":b": bDelta,
                  ":j": jDelta,
                  ":bMin": bDelta < 0 ? Math.abs(bDelta) : 0,
                  ":jMin": jDelta < 0 ? Math.abs(jDelta) : 0,
                  ":now": now,
                },
              },
            },
            {
              Put: {
                TableName: TABLE_NAME,
                Item: buildLogItem({
                  type: "INVENTORY_ADDED",
                  actor,
                  hubId,
                  message: `Inventory adjusted at ${hubRes.Item.name}: ${bDelta} blankets, ${jDelta} jackets`,
                  timestamp: now,
                }),
              },
            },
          ],
        })
      );
      return json(200, { ok: true, hubId });
    } catch (err) {
      if (isConditionalFailure(err)) {
        return json(400, { error: "Adjustment would result in negative hub stock." });
      }
      throw err;
    }
  }

  // Donations recording
  if (path === "/donations") {
    const hubId = String(body.collectionPointId || body.hubId || "").trim();
    const donorLabel = String(body.donorLabel || "").trim();
    const itemType = body.itemType === "jackets" ? "jackets" : "blankets";
    const quantity = Number(body.quantity);
    if (!hubId || !donorLabel || !Number.isInteger(quantity) || quantity < 1) {
      return json(400, { error: "Valid hubId, donorLabel, and quantity >= 1 required." });
    }

    const hubRes = await ddb.send(
      new GetCommand({ TableName: TABLE_NAME, Key: { PK: `HUB#${hubId}`, SK: "META" } })
    );
    if (!hubRes.Item) return json(404, { error: "Hub not found." });

    const donationId = `don-${randomUUID().slice(0, 8)}`;
    const stockField = itemType === "jackets" ? "jacketsQty" : "blanketsQty";

    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: TABLE_NAME,
              Item: {
                PK: `DONATION#${donationId}`,
                SK: "META",
                entityType: "DONATION",
                donationId,
                hubId,
                hubName: hubRes.Item.name,
                donorLabel,
                itemType,
                quantity,
                notes: body.notes ? String(body.notes).trim() : undefined,
                recordedBy: actor,
                createdAt: now,
              },
            },
          },
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `HUB#${hubId}`, SK: "META" },
              UpdateExpression: "SET #stock = #stock + :qty, updatedAt = :now",
              ConditionExpression: "attribute_exists(PK)",
              ExpressionAttributeNames: { "#stock": stockField },
              ExpressionAttributeValues: { ":qty": quantity, ":now": now },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                type: "DONATION_RECORDED",
                actor,
                hubId,
                message: `Donation recorded from ${donorLabel}: +${quantity} ${itemType} at ${hubRes.Item.name}`,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
    return json(201, { ok: true, donationId });
  }

  return json(404, { error: "Unsupported resource route." });
});
