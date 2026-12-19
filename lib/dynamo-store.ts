import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { computeImpactAnalytics } from "./analytics";
import {
  ConfigError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "./errors";
import { logStructured } from "./logger";
import type {
  ActivityAction,
  ActivityLogEntry,
  AdjustInventoryInput,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  CreateShelterInput,
  Delivery,
  Donation,
  RecordDonationInput,
  Shelter,
  UpdateDeliveryInput,
  UpdateShelterInput,
} from "./types";

const REGION = process.env.AWS_REGION || "ap-south-1";
const TABLE_NAME = process.env.TABLE_NAME || "BlanketRunTable";

let docClient: DynamoDBDocumentClient | null = null;

function getDocClient(): DynamoDBDocumentClient {
  if (!docClient) {
    const client = new DynamoDBClient({ region: REGION });
    docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return docClient;
}

function assertAwsError(err: unknown): never {
  if (err && typeof err === "object") {
    const name = (err as { name?: string }).name || "";
    const msg = (err as { message?: string }).message || "";
    if (
      name.includes("Credentials") ||
      name === "ResourceNotFoundException" ||
      msg.includes("Could not load credentials") ||
      msg.includes("Missing credentials")
    ) {
      throw new ConfigError(
        `AWS DynamoDB unavailable (${TABLE_NAME} in ${REGION}): ${msg || name}`
      );
    }
  }
  throw err;
}

function isConditionalFailure(err: unknown): boolean {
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

function buildLogItem(params: {
  action: ActivityAction;
  message: string;
  actor: string;
  deliveryId?: string;
  collectionPointId?: string;
  timestamp?: string;
}) {
  const ts = params.timestamp ?? new Date().toISOString();
  const day = ts.slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 6);
  const sk = `TS#${ts}#${params.deliveryId || "sys"}#${rand}`;
  return {
    PK: `LOG#${day}`,
    SK: sk,
    entityType: "LOG",
    id: sk,
    type: params.action,
    actor: params.actor,
    reqId: params.deliveryId,
    hubId: params.collectionPointId,
    message: params.message,
    timestamp: ts,
  };
}

function mapHub(item: Record<string, unknown>): CollectionPoint {
  return {
    id: String(item.hubId || ""),
    name: String(item.name || ""),
    location: String(item.location || ""),
    blanketsAvailable: Number(item.blanketsQty ?? 0),
    jacketsAvailable: Number(item.jacketsQty ?? 0),
    lat: item.lat !== undefined ? Number(item.lat) : undefined,
    lng: item.lng !== undefined ? Number(item.lng) : undefined,
    updatedAt: String(item.updatedAt || ""),
  };
}

function mapShelter(item: Record<string, unknown>): Shelter {
  return {
    id: String(item.shelterId || ""),
    name: String(item.name || ""),
    address: String(item.address || ""),
    area: String(item.area || ""),
    capacity: Number(item.capacity ?? 0),
    notes: item.notes ? String(item.notes) : undefined,
    lat: item.lat !== undefined ? Number(item.lat) : undefined,
    lng: item.lng !== undefined ? Number(item.lng) : undefined,
    createdAt: String(item.createdAt || ""),
    updatedAt: String(item.updatedAt || ""),
  };
}

function mapDonation(item: Record<string, unknown>): Donation {
  return {
    id: String(item.donationId || ""),
    collectionPointId: String(item.hubId || ""),
    collectionPointName: String(item.hubName || ""),
    donorLabel: String(item.donorLabel || ""),
    itemType: item.itemType === "jackets" ? "jackets" : "blankets",
    quantity: Number(item.quantity ?? 0),
    notes: item.notes ? String(item.notes) : undefined,
    recordedBy: String(item.recordedBy || "Coordinator"),
    createdAt: String(item.createdAt || ""),
  };
}

function mapRequest(item: Record<string, unknown>): Delivery {
  const blankets = Number(item.blanketsNeeded ?? 0);
  const jackets = Number(item.jacketsNeeded ?? 0);
  const itemType =
    item.itemType === "jackets" || (jackets > 0 && blankets === 0)
      ? "jackets"
      : "blankets";
  return {
    id: String(item.reqId || ""),
    collectionPointId: String(item.hubId || ""),
    collectionPointName: String(item.hubName || ""),
    shelterId: item.shelterId ? String(item.shelterId) : undefined,
    shelterName: String(item.shelterName || ""),
    shelterAddress: item.shelterAddress
      ? String(item.shelterAddress)
      : undefined,
    itemType,
    quantity:
      item.quantity !== undefined ? Number(item.quantity) : blankets + jackets,
    blanketsNeeded: blankets,
    jacketsNeeded: jackets,
    volunteerName: String(item.claimedBy || ""),
    claimedAt: item.claimedAt ? String(item.claimedAt) : null,
    deliveredAt: item.deliveredAt ? String(item.deliveredAt) : null,
    status: (item.status as Delivery["status"]) || "OPEN",
    version: item.version !== undefined ? Number(item.version) : 1,
    createdAt: String(item.createdAt || ""),
    updatedAt: String(item.updatedAt || ""),
  };
}

function mapLog(item: Record<string, unknown>): ActivityLogEntry {
  const rawType = String(item.type || "REQUEST_POSTED");
  const actionMap: Record<string, ActivityAction> = {
    CLAIMED: "PICKUP_CLAIMED",
    PICKUP_CLAIMED: "PICKUP_CLAIMED",
    CLAIM_CANCELLED: "CLAIM_CANCELLED",
    DELIVERED: "DELIVERY_COMPLETED",
    DELIVERY_COMPLETED: "DELIVERY_COMPLETED",
    CONFLICT_BLOCKED: "CONFLICT_BLOCKED",
    REQUEST_POSTED: "REQUEST_POSTED",
    REQUEST_UPDATED: "REQUEST_UPDATED",
    REQUEST_CANCELLED: "REQUEST_CANCELLED",
    SHELTER_REGISTERED: "SHELTER_REGISTERED",
    SHELTER_UPDATED: "SHELTER_UPDATED",
    INVENTORY_ADDED: "INVENTORY_ADDED",
    DONATION_RECORDED: "DONATION_RECORDED",
    SYSTEM_RESET: "SYSTEM_RESET",
  };
  return {
    id: String(item.id || item.SK || ""),
    action: actionMap[rawType] ?? "REQUEST_POSTED",
    message: String(item.message || ""),
    actor: String(item.actor || "System"),
    deliveryId: item.reqId ? String(item.reqId) : undefined,
    collectionPointId: item.hubId ? String(item.hubId) : undefined,
    timestamp: String(item.timestamp || ""),
  };
}

export async function getDynamoSnapshot(): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const items: Array<Record<string, unknown>> = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  try {
    do {
      const res = await client.send(
        new ScanCommand({
          TableName: TABLE_NAME,
          ExclusiveStartKey: exclusiveStartKey,
        })
      );
      if (res.Items) {
        items.push(...(res.Items as Array<Record<string, unknown>>));
      }
      exclusiveStartKey = res.LastEvaluatedKey;
    } while (exclusiveStartKey);
  } catch (err) {
    assertAwsError(err);
  }

  const collectionPoints = items
    .filter((i) => String(i.PK || "").startsWith("HUB#") && i.SK === "META")
    .map(mapHub)
    .sort((a, b) => a.id.localeCompare(b.id));

  const shelters = items
    .filter((i) => String(i.PK || "").startsWith("SHELTER#") && i.SK === "META")
    .map(mapShelter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const donations = items
    .filter((i) => String(i.PK || "").startsWith("DONATION#") && i.SK === "META")
    .map(mapDonation)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const deliveries = items
    .filter((i) => String(i.PK || "").startsWith("REQ#") && i.SK === "META")
    .map(mapRequest)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const activityLog = items
    .filter((i) => String(i.PK || "").startsWith("LOG#"))
    .map(mapLog)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 200);

  return {
    collectionPoints,
    shelters,
    donations,
    deliveries,
    activityLog,
    analytics: computeImpactAnalytics({
      collectionPoints,
      deliveries,
      shelters,
      activityLog,
    }),
    mode: "aws",
    syncedAt: new Date().toISOString(),
  };
}

export async function createDynamoDelivery(
  input: CreateDeliveryInput
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const shelterName = input.shelterName.trim();
  const coordinatorName = (input.coordinatorName || "Shelter Coordinator").trim();
  const quantity = Number(input.quantity);

  if (!shelterName) throw new ValidationError("Shelter name is required.");
  if (input.itemType !== "blankets" && input.itemType !== "jackets") {
    throw new ValidationError("Item type must be 'blankets' or 'jackets'.");
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
    throw new ValidationError("Quantity must be between 1 and 500.");
  }

  let hub: Record<string, unknown> | undefined;
  try {
    const res = await client.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `HUB#${input.collectionPointId}`, SK: "META" },
      })
    );
    hub = res.Item as Record<string, unknown> | undefined;
  } catch (err) {
    assertAwsError(err);
  }

  if (!hub) throw new NotFoundError("Selected collection point not found.");

  const available =
    input.itemType === "blankets"
      ? Number(hub.blanketsQty ?? 0)
      : Number(hub.jacketsQty ?? 0);
  if (quantity > available) {
    throw new ValidationError(
      `Requested ${quantity} ${input.itemType}, but ${hub.name} only has ${available} available.`
    );
  }

  const now = new Date().toISOString();
  const reqId = `del-${Date.now().toString().slice(-5)}-${Math.random()
    .toString(36)
    .slice(2, 5)}`;

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: TABLE_NAME,
              Item: {
                PK: `REQ#${reqId}`,
                SK: "META",
                entityType: "REQ",
                reqId,
                hubId: hub.hubId,
                hubName: hub.name,
                shelterId: input.shelterId,
                shelterName,
                shelterAddress: input.shelterAddress,
                blanketsNeeded: input.itemType === "blankets" ? quantity : 0,
                jacketsNeeded: input.itemType === "jackets" ? quantity : 0,
                itemType: input.itemType,
                quantity,
                status: "OPEN",
                claimedBy: null,
                claimedAt: null,
                deliveredAt: null,
                version: 1,
                GSI1PK: "STATUS#OPEN",
                GSI1SK: `${now}#${reqId}`,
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
                action: "REQUEST_POSTED",
                message: `Urgent request posted: ${quantity} ${input.itemType} from ${hub.name} for ${shelterName}`,
                actor: coordinatorName,
                deliveryId: reqId,
                collectionPointId: String(hub.hubId),
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    assertAwsError(err);
  }

  logStructured("INFO", "dynamo_request_created", { reqId, hubId: hub.hubId });
  return getDynamoSnapshot();
}

export async function claimDynamoDelivery(
  deliveryId: string,
  volunteerNameRaw: string,
  idempotencyKey?: string
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const volunteerName = volunteerNameRaw.trim();
  if (!volunteerName) {
    throw new ValidationError("Volunteer name is required to claim a pickup.");
  }

  let reqItem: Record<string, unknown> | undefined;
  try {
    const res = await client.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
      })
    );
    reqItem = res.Item as Record<string, unknown> | undefined;
  } catch (err) {
    assertAwsError(err);
  }

  if (!reqItem) throw new NotFoundError("Delivery request not found.");

  if (
    idempotencyKey &&
    reqItem.status === "CLAIMED" &&
    reqItem.idempotencyKey === idempotencyKey &&
    reqItem.claimedBy === volunteerName
  ) {
    return getDynamoSnapshot();
  }

  const blanketsNeeded = Number(reqItem.blanketsNeeded ?? 0);
  const jacketsNeeded = Number(reqItem.jacketsNeeded ?? 0);
  const now = new Date().toISOString();

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `REQ#${deliveryId}`, SK: "META" },
              UpdateExpression:
                "SET #status = :claimed, claimedBy = :volunteer, claimedAt = :now, idempotencyKey = :idemKey, GSI1PK = :gsiClaimed, updatedAt = :now, version = version + :one",
              ConditionExpression: "attribute_exists(PK) AND #status = :open",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":open": "OPEN",
                ":claimed": "CLAIMED",
                ":volunteer": volunteerName,
                ":now": now,
                ":idemKey": idempotencyKey || null,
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
                action: "PICKUP_CLAIMED",
                message: `${volunteerName} claimed ${reqItem.quantity} ${reqItem.itemType} from ${reqItem.hubName} for ${reqItem.shelterName}`,
                actor: volunteerName,
                deliveryId,
                collectionPointId: String(reqItem.hubId),
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      const snapshot = await getDynamoSnapshot();
      const latest = snapshot.deliveries.find((d) => d.id === deliveryId);
      const conflictMsg = latest?.volunteerName
        ? `Blocked by atomic lock — already claimed by ${latest.volunteerName}`
        : "Blocked by atomic lock — insufficient hub stock at collection point";

      await client
        .send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item: buildLogItem({
              action: "CONFLICT_BLOCKED",
              message: `${volunteerName}: ${conflictMsg} (${reqItem.shelterName})`,
              actor: volunteerName,
              deliveryId,
              collectionPointId: String(reqItem.hubId),
              timestamp: now,
            }),
          })
        )
        .catch(() => {});

      throw new ConflictError(conflictMsg, await getDynamoSnapshot(), {
        code: "CLAIM_CONFLICT",
        claimedBy: latest?.volunteerName || null,
        claimedAt: latest?.claimedAt || null,
        hubStockInsufficient: !latest?.volunteerName,
      });
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function cancelDynamoClaim(
  deliveryId: string,
  actorNameRaw: string,
  isPrivileged = false
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const res = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  const reqItem = res.Item as Record<string, unknown> | undefined;
  if (!reqItem) throw new NotFoundError("Delivery request not found.");
  if (reqItem.status !== "CLAIMED") {
    throw new ConflictError("Only CLAIMED pickups can be cancelled.");
  }

  const actorName = actorNameRaw.trim();
  if (!isPrivileged && reqItem.claimedBy !== actorName) {
    throw new ForbiddenError(
      `Only ${reqItem.claimedBy} or a coordinator can cancel this claim.`
    );
  }

  const blankets = Number(reqItem.blanketsNeeded ?? 0);
  const jackets = Number(reqItem.jacketsNeeded ?? 0);
  const now = new Date().toISOString();

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `REQ#${deliveryId}`, SK: "META" },
              UpdateExpression:
                "SET #status = :open, claimedBy = :nullVal, claimedAt = :nullVal, GSI1PK = :gsiOpen, updatedAt = :now, version = version + :one",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :claimed",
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
                action: "CLAIM_CANCELLED",
                message: `${actorName || reqItem.claimedBy} released claim on ${reqItem.quantity} ${reqItem.itemType} for ${reqItem.shelterName}`,
                actor: actorName || String(reqItem.claimedBy),
                deliveryId,
                collectionPointId: String(reqItem.hubId),
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      throw new ConflictError(
        "Claim status changed concurrently — refreshed.",
        await getDynamoSnapshot()
      );
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function markDynamoDelivered(
  deliveryId: string,
  claimedByRaw?: string,
  isPrivileged = false
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const res = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  const reqItem = res.Item as Record<string, unknown> | undefined;
  if (!reqItem) throw new NotFoundError("Delivery request not found.");

  const expectedVolunteer = String(reqItem.claimedBy || "");
  if (!isPrivileged && claimedByRaw && expectedVolunteer !== claimedByRaw.trim()) {
    throw new ConflictError(
      `Only claiming volunteer (${expectedVolunteer}) can complete this delivery.`,
      await getDynamoSnapshot(),
      { code: "DELIVER_CONFLICT", claimedBy: expectedVolunteer }
    );
  }

  const now = new Date().toISOString();
  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `REQ#${deliveryId}`, SK: "META" },
              UpdateExpression:
                "SET #status = :delivered, deliveredAt = :now, GSI1PK = :gsiDelivered, updatedAt = :now, version = version + :one",
              ConditionExpression:
                "attribute_exists(PK) AND #status = :claimed AND claimedBy = :claimedBy",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":claimed": "CLAIMED",
                ":delivered": "DELIVERED",
                ":claimedBy": expectedVolunteer,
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
                action: "DELIVERY_COMPLETED",
                message: `${expectedVolunteer} delivered ${reqItem.quantity} ${reqItem.itemType} to ${reqItem.shelterName}`,
                actor: expectedVolunteer || "Volunteer",
                deliveryId,
                collectionPointId: String(reqItem.hubId),
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      throw new ConflictError(
        "Delivery status changed concurrently — refreshed.",
        await getDynamoSnapshot()
      );
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function updateDynamoDelivery(
  deliveryId: string,
  input: UpdateDeliveryInput
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const res = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  const reqItem = res.Item as Record<string, unknown> | undefined;
  if (!reqItem) throw new NotFoundError("Delivery request not found.");
  if (reqItem.status === "DELIVERED") {
    throw new ValidationError("Completed deliveries cannot be edited.");
  }

  const newQty =
    input.quantity !== undefined ? Number(input.quantity) : Number(reqItem.quantity);
  if (!Number.isInteger(newQty) || newQty < 1 || newQty > 500) {
    throw new ValidationError("Quantity must be between 1 and 500.");
  }

  const expectedVersion =
    input.version !== undefined ? Number(input.version) : Number(reqItem.version ?? 1);
  const newHubId = input.collectionPointId || String(reqItem.hubId);
  const hubRes = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `HUB#${newHubId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));
  if (!hubRes.Item) throw new NotFoundError("Target collection hub not found.");

  const now = new Date().toISOString();
  const itemType = reqItem.itemType === "jackets" ? "jackets" : "blankets";
  const newBlankets = itemType === "blankets" ? newQty : 0;
  const newJackets = itemType === "jackets" ? newQty : 0;
  const newShelter = input.shelterName?.trim() || String(reqItem.shelterName);

  const transactItems: Array<Record<string, unknown>> = [
    {
      Update: {
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
        UpdateExpression:
          "SET hubId = :hubId, hubName = :hubName, shelterName = :shelter, blanketsNeeded = :b, jacketsNeeded = :j, quantity = :qty, updatedAt = :now, version = version + :one",
        ConditionExpression:
          "attribute_exists(PK) AND version = :expectedVersion AND #status <> :delivered",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":hubId": newHubId,
          ":hubName": hubRes.Item.name,
          ":shelter": newShelter,
          ":b": newBlankets,
          ":j": newJackets,
          ":qty": newQty,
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
          action: "REQUEST_UPDATED",
          message: `Updated ${newShelter}: ${reqItem.quantity} → ${newQty} ${itemType} · ${hubRes.Item.name}`,
          actor: input.actor || "Shelter Coordinator",
          deliveryId,
          collectionPointId: newHubId,
          timestamp: now,
        }),
      },
    },
  ];

  if (reqItem.status === "CLAIMED") {
    const oldB = Number(reqItem.blanketsNeeded ?? 0);
    const oldJ = Number(reqItem.jacketsNeeded ?? 0);
    const bDelta = newBlankets - oldB;
    const jDelta = newJackets - oldJ;
    if (newHubId === reqItem.hubId) {
      transactItems.push({
        Update: {
          TableName: TABLE_NAME,
          Key: { PK: `HUB#${newHubId}`, SK: "META" },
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
    } else {
      transactItems.push(
        {
          Update: {
            TableName: TABLE_NAME,
            Key: { PK: `HUB#${reqItem.hubId}`, SK: "META" },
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
            Key: { PK: `HUB#${newHubId}`, SK: "META" },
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
    await client.send(
      new TransactWriteCommand({
        TransactItems: transactItems as never,
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      throw new ConflictError(
        "Request version or hub stock changed concurrently — refreshed.",
        await getDynamoSnapshot()
      );
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function cancelDynamoDelivery(
  deliveryId: string,
  actorRaw = "Shelter Coordinator"
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const res = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `REQ#${deliveryId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  const reqItem = res.Item as Record<string, unknown> | undefined;
  if (!reqItem) throw new NotFoundError("Delivery request not found.");

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Delete: {
              TableName: TABLE_NAME,
              Key: { PK: `REQ#${deliveryId}`, SK: "META" },
              ConditionExpression: "attribute_exists(PK) AND #status = :open",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":open": "OPEN" },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                action: "REQUEST_CANCELLED",
                message: `Cancelled open request for ${reqItem.quantity} ${reqItem.itemType} to ${reqItem.shelterName}`,
                actor: actorRaw.trim() || "Shelter Coordinator",
                deliveryId,
                collectionPointId: String(reqItem.hubId),
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      throw new ConflictError(
        "Cannot cancel request: it was already claimed.",
        await getDynamoSnapshot()
      );
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function createDynamoShelter(
  input: CreateShelterInput,
  actor = "Shelter Coordinator"
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const name = input.name.trim();
  const address = input.address.trim();
  const area = input.area.trim();
  const capacity = Number(input.capacity);
  if (!name || !address || !area || !Number.isInteger(capacity) || capacity < 1) {
    throw new ValidationError("Valid shelter name, address, area, and capacity > 0 are required.");
  }

  const now = new Date().toISOString();
  const shelterId = `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: TABLE_NAME,
              Item: {
                PK: `SHELTER#${shelterId}`,
                SK: "META",
                entityType: "SHELTER",
                shelterId,
                name,
                address,
                area,
                capacity,
                notes: input.notes?.trim() || undefined,
                lat: input.lat,
                lng: input.lng,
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
                action: "SHELTER_REGISTERED",
                message: `Registered shelter: ${name} (${area}, capacity ${capacity})`,
                actor,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function updateDynamoShelter(
  shelterId: string,
  input: UpdateShelterInput,
  actor = "Shelter Coordinator"
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const existing = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `SHELTER#${shelterId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  if (!existing.Item) throw new NotFoundError("Shelter not found.");

  const now = new Date().toISOString();
  const nextName = input.name?.trim() || String(existing.Item.name);
  const nextAddress = input.address?.trim() || String(existing.Item.address);
  const nextArea = input.area?.trim() || String(existing.Item.area);
  const nextCap =
    input.capacity !== undefined
      ? Number(input.capacity)
      : Number(existing.Item.capacity);

  try {
    await client.send(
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
                ":addr": nextAddress,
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
                action: "SHELTER_UPDATED",
                message: `Updated shelter details for ${nextName}`,
                actor,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function adjustDynamoInventory(
  input: AdjustInventoryInput
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const hubRes = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `HUB#${input.collectionPointId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  if (!hubRes.Item) throw new NotFoundError("Collection hub not found.");

  const blanketsDelta = Number(input.blanketsDelta || 0);
  const jacketsDelta = Number(input.jacketsDelta || 0);
  if (
    !Number.isInteger(blanketsDelta) ||
    !Number.isInteger(jacketsDelta) ||
    (blanketsDelta === 0 && jacketsDelta === 0)
  ) {
    throw new ValidationError("Specify non-zero integer inventory changes.");
  }

  const now = new Date().toISOString();
  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `HUB#${input.collectionPointId}`, SK: "META" },
              UpdateExpression:
                "SET blanketsQty = blanketsQty + :bDelta, jacketsQty = jacketsQty + :jDelta, updatedAt = :now",
              ConditionExpression:
                "attribute_exists(PK) AND blanketsQty >= :bMin AND jacketsQty >= :jMin",
              ExpressionAttributeValues: {
                ":bDelta": blanketsDelta,
                ":jDelta": jacketsDelta,
                ":bMin": blanketsDelta < 0 ? Math.abs(blanketsDelta) : 0,
                ":jMin": jacketsDelta < 0 ? Math.abs(jacketsDelta) : 0,
                ":now": now,
              },
            },
          },
          {
            Put: {
              TableName: TABLE_NAME,
              Item: buildLogItem({
                action: "INVENTORY_ADDED",
                message: `Inventory adjusted at ${hubRes.Item.name}: ${blanketsDelta} blankets, ${jacketsDelta} jackets`,
                actor: input.actor || "Shelter Coordinator",
                collectionPointId: input.collectionPointId,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      throw new ValidationError("Inventory adjustment would result in negative stock.");
    }
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}

export async function recordDynamoDonation(
  input: RecordDonationInput
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const hubRes = await client
    .send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { PK: `HUB#${input.collectionPointId}`, SK: "META" },
      })
    )
    .catch((err) => assertAwsError(err));

  if (!hubRes.Item) throw new NotFoundError("Collection hub not found.");

  const donorLabel = input.donorLabel.trim();
  const quantity = Number(input.quantity);
  if (!donorLabel || !Number.isInteger(quantity) || quantity < 1) {
    throw new ValidationError("Valid donor label and quantity >= 1 required.");
  }

  const now = new Date().toISOString();
  const donationId = `don-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const stockField =
    input.itemType === "blankets" ? "blanketsQty" : "jacketsQty";

  try {
    await client.send(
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
                hubId: input.collectionPointId,
                hubName: hubRes.Item.name,
                donorLabel,
                itemType: input.itemType,
                quantity,
                notes: input.notes?.trim() || undefined,
                recordedBy: input.recordedBy || "Shelter Coordinator",
                createdAt: now,
              },
            },
          },
          {
            Update: {
              TableName: TABLE_NAME,
              Key: { PK: `HUB#${input.collectionPointId}`, SK: "META" },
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
                action: "DONATION_RECORDED",
                message: `Donation recorded from ${donorLabel}: +${quantity} ${input.itemType} at ${hubRes.Item.name}`,
                actor: input.recordedBy || "Shelter Coordinator",
                collectionPointId: input.collectionPointId,
                timestamp: now,
              }),
            },
          },
        ],
      })
    );
  } catch (err) {
    assertAwsError(err);
  }

  return getDynamoSnapshot();
}
