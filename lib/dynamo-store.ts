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
import { ConflictError, NotFoundError, ValidationError } from "./errors";
import { createSeedData } from "./seed";
import type {
  ActivityLogEntry,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  Delivery,
  UpdateDeliveryInput,
} from "./types";

const REGION = process.env.AWS_REGION || "ap-south-1";
const CP_TABLE =
  process.env.DYNAMODB_COLLECTION_POINTS_TABLE || "CollectionPoints";
const DELIVERIES_TABLE =
  process.env.DYNAMODB_DELIVERIES_TABLE || "Deliveries";
const ACTIVITY_TABLE =
  process.env.DYNAMODB_ACTIVITY_LOG_TABLE || "BlanketRun_ActivityLog";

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

async function logActivity(
  entry: Omit<ActivityLogEntry, "id" | "timestamp"> & { timestamp?: string }
) {
  const client = getDocClient();
  const item: ActivityLogEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: entry.timestamp ?? new Date().toISOString(),
    action: entry.action,
    message: entry.message,
    actor: entry.actor,
    deliveryId: entry.deliveryId,
    collectionPointId: entry.collectionPointId,
  };
  await client.send(
    new PutCommand({
      TableName: ACTIVITY_TABLE,
      Item: item,
    })
  );
}

export async function getDynamoSnapshot(): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const [cpRes, delRes, actRes] = await Promise.all([
    client.send(new ScanCommand({ TableName: CP_TABLE })),
    client.send(new ScanCommand({ TableName: DELIVERIES_TABLE })),
    client.send(new ScanCommand({ TableName: ACTIVITY_TABLE })),
  ]);

  let collectionPoints = (cpRes.Items ?? []) as CollectionPoint[];
  let deliveries = (delRes.Items ?? []) as Delivery[];
  let activityLog = (actRes.Items ?? []) as ActivityLogEntry[];

  // Auto-seed empty DynamoDB tables on first boot
  if (collectionPoints.length === 0 && deliveries.length === 0) {
    const seed = createSeedData();
    await Promise.all([
      ...seed.collectionPoints.map((Item) =>
        client.send(new PutCommand({ TableName: CP_TABLE, Item }))
      ),
      ...seed.deliveries.map((Item) =>
        client.send(new PutCommand({ TableName: DELIVERIES_TABLE, Item }))
      ),
      ...seed.activityLog.map((Item) =>
        client.send(new PutCommand({ TableName: ACTIVITY_TABLE, Item }))
      ),
    ]);
    collectionPoints = seed.collectionPoints;
    deliveries = seed.deliveries;
    activityLog = seed.activityLog;
  }

  deliveries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  activityLog.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    collectionPoints,
    deliveries,
    activityLog: activityLog.slice(0, 100),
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

  if (!shelterName) {
    throw new ValidationError("Shelter name is required.");
  }
  if (input.itemType !== "blankets" && input.itemType !== "jackets") {
    throw new ValidationError("Item type must be 'blankets' or 'jackets'.");
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
    throw new ValidationError("Quantity must be a whole number between 1 and 500.");
  }

  const cpRes = await client.send(
    new GetCommand({ TableName: CP_TABLE, Key: { id: input.collectionPointId } })
  );
  const cp = cpRes.Item as CollectionPoint | undefined;
  if (!cp) {
    throw new NotFoundError("Selected collection point not found.");
  }

  const available =
    input.itemType === "blankets" ? cp.blanketsAvailable : cp.jacketsAvailable;
  if (quantity > available) {
    throw new ValidationError(
      `Requested ${quantity} ${input.itemType}, but ${cp.name} only has ${available} available.`
    );
  }

  const now = new Date().toISOString();
  const delivery: Delivery = {
    id: `del-${Date.now().toString().slice(-5)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`,
    collectionPointId: cp.id,
    collectionPointName: cp.name,
    shelterName,
    itemType: input.itemType,
    quantity,
    volunteerName: "",
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
  };

  await client.send(
    new PutCommand({
      TableName: DELIVERIES_TABLE,
      Item: delivery,
      ConditionExpression: "attribute_not_exists(id)",
    })
  );

  await logActivity({
    action: "REQUEST_POSTED",
    message: `Urgent request posted: ${quantity} ${input.itemType} from ${cp.name} for ${shelterName}`,
    actor: coordinatorName,
    deliveryId: delivery.id,
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getDynamoSnapshot();
}

export async function claimDynamoDelivery(
  deliveryId: string,
  volunteerNameRaw: string
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const volunteerName = volunteerNameRaw.trim();
  if (!volunteerName) {
    throw new ValidationError("Volunteer name is required to claim a pickup.");
  }

  const delRes = await client.send(
    new GetCommand({ TableName: DELIVERIES_TABLE, Key: { id: deliveryId } })
  );
  const delivery = delRes.Item as Delivery | undefined;
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  const stockField =
    delivery.itemType === "blankets" ? "blanketsAvailable" : "jacketsAvailable";
  const now = new Date().toISOString();

  try {
    await client.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: DELIVERIES_TABLE,
              Key: { id: delivery.id },
              UpdateExpression:
                "SET #status = :claimed, volunteerName = :volunteer, updatedAt = :now",
              ConditionExpression: "#status = :open AND quantity = :qty",
              ExpressionAttributeNames: { "#status": "status" },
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
              TableName: CP_TABLE,
              Key: { id: delivery.collectionPointId },
              UpdateExpression:
                "SET #stock = #stock - :qty, updatedAt = :now",
              ConditionExpression: "#stock >= :qty",
              ExpressionAttributeNames: { "#stock": stockField },
              ExpressionAttributeValues: {
                ":qty": delivery.quantity,
                ":now": now,
              },
            },
          },
        ],
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      await logActivity({
        action: "CONFLICT_BLOCKED",
        message: `Conflict blocked: ${volunteerName} tried to claim ${delivery.quantity} ${delivery.itemType} for ${delivery.shelterName}`,
        actor: volunteerName,
        deliveryId: delivery.id,
        collectionPointId: delivery.collectionPointId,
        timestamp: now,
      });
      const snapshot = await getDynamoSnapshot();
      throw new ConflictError(
        "Already claimed by another volunteer — stock refreshed",
        snapshot
      );
    }
    throw err;
  }

  await logActivity({
    action: "PICKUP_CLAIMED",
    message: `${volunteerName} claimed ${delivery.quantity} ${delivery.itemType} from ${delivery.collectionPointName} for ${delivery.shelterName}`,
    actor: volunteerName,
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
    timestamp: now,
  });

  return getDynamoSnapshot();
}

export async function markDynamoDelivered(
  deliveryId: string
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const delRes = await client.send(
    new GetCommand({ TableName: DELIVERIES_TABLE, Key: { id: deliveryId } })
  );
  const delivery = delRes.Item as Delivery | undefined;
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  const now = new Date().toISOString();
  try {
    await client.send(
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
    if (isConditionalFailure(err)) {
      const snapshot = await getDynamoSnapshot();
      throw new ConflictError(
        "Delivery status changed before completion — refreshed.",
        snapshot
      );
    }
    throw err;
  }

  await logActivity({
    action: "DELIVERY_COMPLETED",
    message: `${delivery.volunteerName} delivered ${delivery.quantity} ${delivery.itemType} to ${delivery.shelterName}`,
    actor: delivery.volunteerName || "Volunteer",
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
    timestamp: now,
  });

  return getDynamoSnapshot();
}

export async function updateDynamoDelivery(
  deliveryId: string,
  input: UpdateDeliveryInput
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const delRes = await client.send(
    new GetCommand({ TableName: DELIVERIES_TABLE, Key: { id: deliveryId } })
  );
  const delivery = delRes.Item as Delivery | undefined;
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }
  if (delivery.status === "DELIVERED") {
    throw new ValidationError("Completed deliveries cannot be edited.");
  }

  const newQty =
    input.quantity !== undefined ? Number(input.quantity) : delivery.quantity;
  if (!Number.isInteger(newQty) || newQty < 1 || newQty > 500) {
    throw new ValidationError("Quantity must be a whole number between 1 and 500.");
  }

  const newShelter =
    input.shelterName !== undefined
      ? input.shelterName.trim()
      : delivery.shelterName;
  if (!newShelter) {
    throw new ValidationError("Shelter name cannot be empty.");
  }

  const now = new Date().toISOString();
  const stockField =
    delivery.itemType === "blankets" ? "blanketsAvailable" : "jacketsAvailable";
  const delta = newQty - delivery.quantity;

  try {
    if (delivery.status === "OPEN") {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: DELIVERIES_TABLE,
                Key: { id: delivery.id },
                UpdateExpression:
                  "SET quantity = :newQty, shelterName = :shelter, updatedAt = :now",
                ConditionExpression: "#status = :open",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":open": "OPEN",
                  ":newQty": newQty,
                  ":shelter": newShelter,
                  ":now": now,
                },
              },
            },
            {
              ConditionCheck: {
                TableName: CP_TABLE,
                Key: { id: delivery.collectionPointId },
                ConditionExpression: "#stock >= :newQty",
                ExpressionAttributeNames: { "#stock": stockField },
                ExpressionAttributeValues: { ":newQty": newQty },
              },
            },
          ],
        })
      );
    } else {
      await client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: DELIVERIES_TABLE,
                Key: { id: delivery.id },
                UpdateExpression:
                  "SET quantity = :newQty, shelterName = :shelter, updatedAt = :now",
                ConditionExpression: "#status = :claimed AND quantity = :oldQty",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":claimed": "CLAIMED",
                  ":oldQty": delivery.quantity,
                  ":newQty": newQty,
                  ":shelter": newShelter,
                  ":now": now,
                },
              },
            },
            {
              Update: {
                TableName: CP_TABLE,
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
    }
  } catch (err) {
    if (isConditionalFailure(err)) {
      const snapshot = await getDynamoSnapshot();
      throw new ConflictError(
        "Stock or delivery status changed concurrently — refreshed.",
        snapshot
      );
    }
    throw err;
  }

  await logActivity({
    action: "REQUEST_UPDATED",
    message: `Updated ${newShelter} (${delivery.status.toLowerCase()}): ${delivery.quantity} → ${newQty} ${delivery.itemType}`,
    actor: (input.actor || "Shelter Coordinator").trim(),
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
    timestamp: now,
  });

  return getDynamoSnapshot();
}

export async function cancelDynamoDelivery(
  deliveryId: string,
  actorRaw = "Shelter Coordinator"
): Promise<AppStateSnapshot> {
  const client = getDocClient();
  const delRes = await client.send(
    new GetCommand({ TableName: DELIVERIES_TABLE, Key: { id: deliveryId } })
  );
  const delivery = delRes.Item as Delivery | undefined;
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  try {
    await client.send(
      new DeleteCommand({
        TableName: DELIVERIES_TABLE,
        Key: { id: deliveryId },
        ConditionExpression: "#status = :open",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":open": "OPEN" },
      })
    );
  } catch (err) {
    if (isConditionalFailure(err)) {
      const snapshot = await getDynamoSnapshot();
      throw new ConflictError(
        "Cannot cancel request: it was already claimed by a volunteer.",
        snapshot
      );
    }
    throw err;
  }

  await logActivity({
    action: "REQUEST_CANCELLED",
    message: `Cancelled open request for ${delivery.quantity} ${delivery.itemType} to ${delivery.shelterName}`,
    actor: actorRaw.trim() || "Shelter Coordinator",
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
  });

  return getDynamoSnapshot();
}
