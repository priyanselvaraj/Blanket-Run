import { ConflictError, NotFoundError, ValidationError } from "./errors";
import { createSeedData } from "./seed";
import type {
  ActivityAction,
  ActivityLogEntry,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  Delivery,
  UpdateDeliveryInput,
} from "./types";

interface MockDatabaseState {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  activityLog: ActivityLogEntry[];
  idempotencyKeys: Record<string, string>;
}

declare global {
  // eslint-disable-next-line no-var
  var __blanketRunMockDb: MockDatabaseState | undefined;
}

function getDb(): MockDatabaseState {
  if (!globalThis.__blanketRunMockDb) {
    const seed = createSeedData();
    globalThis.__blanketRunMockDb = {
      ...seed,
      idempotencyKeys: {},
    };
  }
  return globalThis.__blanketRunMockDb;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function appendActivity(
  db: MockDatabaseState,
  entry: Omit<ActivityLogEntry, "id" | "timestamp"> & { timestamp?: string }
) {
  const logEntry: ActivityLogEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: entry.timestamp ?? new Date().toISOString(),
    action: entry.action as ActivityAction,
    message: entry.message,
    actor: entry.actor,
    deliveryId: entry.deliveryId,
    collectionPointId: entry.collectionPointId,
  };
  db.activityLog.unshift(logEntry);
  if (db.activityLog.length > 100) {
    db.activityLog.length = 100;
  }
  return logEntry;
}

export function getMockSnapshot(): AppStateSnapshot {
  const db = getDb();
  return {
    collectionPoints: clone(db.collectionPoints),
    deliveries: clone(db.deliveries),
    activityLog: clone(db.activityLog),
    mode: "mock",
    syncedAt: new Date().toISOString(),
  };
}

export function resetMockStore(wipeLogs = false): AppStateSnapshot {
  const currentLogs = wipeLogs
    ? []
    : getDb().activityLog.filter((e) => e.action !== "SYSTEM_RESET");
  const fresh = createSeedData();
  globalThis.__blanketRunMockDb = {
    collectionPoints: fresh.collectionPoints,
    deliveries: fresh.deliveries,
    activityLog: wipeLogs ? fresh.activityLog : currentLogs,
    idempotencyKeys: {},
  };
  if (!wipeLogs) {
    appendActivity(globalThis.__blanketRunMockDb, {
      action: "SYSTEM_RESET",
      message: "Hubs and requests restored to seed state (activity log preserved)",
      actor: "System",
    });
  }
  return getMockSnapshot();
}

export function createMockDelivery(input: CreateDeliveryInput): AppStateSnapshot {
  const db = getDb();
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

  const cp = db.collectionPoints.find((c) => c.id === input.collectionPointId);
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
    blanketsNeeded: input.itemType === "blankets" ? quantity : 0,
    jacketsNeeded: input.itemType === "jackets" ? quantity : 0,
    volunteerName: "",
    claimedAt: null,
    status: "OPEN",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  db.deliveries.unshift(delivery);
  appendActivity(db, {
    action: "REQUEST_POSTED",
    message: `Urgent request posted: ${quantity} ${input.itemType} from ${cp.name} for ${shelterName}`,
    actor: coordinatorName,
    deliveryId: delivery.id,
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function claimMockDelivery(
  deliveryId: string,
  volunteerNameRaw: string,
  idempotencyKey?: string
): AppStateSnapshot {
  const db = getDb();
  const volunteerName = volunteerNameRaw.trim();
  if (!volunteerName) {
    throw new ValidationError("Volunteer name is required to claim a pickup.");
  }

  const delivery = db.deliveries.find((d) => d.id === deliveryId);
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  if (
    idempotencyKey &&
    db.idempotencyKeys[`${deliveryId}:${idempotencyKey}`] === volunteerName &&
    delivery.status === "CLAIMED" &&
    delivery.volunteerName === volunteerName
  ) {
    return getMockSnapshot();
  }

  const cp = db.collectionPoints.find((c) => c.id === delivery.collectionPointId);
  if (!cp) {
    throw new NotFoundError("Collection point not found.");
  }

  const now = new Date().toISOString();

  // Atomic Conditional Check #1: status = :open
  if (delivery.status !== "OPEN") {
    const claimedBy = delivery.volunteerName || "another volunteer";
    const msg = `Blocked by atomic lock — already claimed by ${claimedBy}`;
    appendActivity(db, {
      action: "CONFLICT_BLOCKED",
      message: `${volunteerName}: ${msg} (${delivery.shelterName})`,
      actor: volunteerName,
      deliveryId: delivery.id,
      collectionPointId: cp.id,
      timestamp: now,
    });
    throw new ConflictError(msg, getMockSnapshot(), {
      code: "CLAIM_CONFLICT",
      claimedBy: delivery.volunteerName || null,
      claimedAt: delivery.claimedAt || delivery.updatedAt || null,
      hubStockInsufficient: false,
    });
  }

  // Atomic Conditional Check #2: availableQuantity >= :qty
  const available =
    delivery.itemType === "blankets" ? cp.blanketsAvailable : cp.jacketsAvailable;

  if (available < delivery.quantity) {
    const msg = `Blocked by atomic lock — insufficient ${delivery.itemType} at ${cp.name} (${available} left)`;
    appendActivity(db, {
      action: "CONFLICT_BLOCKED",
      message: `${volunteerName}: ${msg}`,
      actor: volunteerName,
      deliveryId: delivery.id,
      collectionPointId: cp.id,
      timestamp: now,
    });
    throw new ConflictError(msg, getMockSnapshot(), {
      code: "CLAIM_CONFLICT",
      claimedBy: null,
      claimedAt: null,
      hubStockInsufficient: true,
    });
  }

  if (delivery.itemType === "blankets") {
    cp.blanketsAvailable -= delivery.quantity;
  } else {
    cp.jacketsAvailable -= delivery.quantity;
  }
  cp.updatedAt = now;

  delivery.status = "CLAIMED";
  delivery.volunteerName = volunteerName;
  delivery.claimedAt = now;
  delivery.updatedAt = now;
  delivery.version = (delivery.version ?? 1) + 1;

  if (idempotencyKey) {
    db.idempotencyKeys[`${deliveryId}:${idempotencyKey}`] = volunteerName;
  }

  appendActivity(db, {
    action: "PICKUP_CLAIMED",
    message: `${volunteerName} claimed ${delivery.quantity} ${delivery.itemType} from ${cp.name} for ${delivery.shelterName}`,
    actor: volunteerName,
    deliveryId: delivery.id,
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function markMockDelivered(
  deliveryId: string,
  claimedByRaw?: string
): AppStateSnapshot {
  const db = getDb();
  const delivery = db.deliveries.find((d) => d.id === deliveryId);
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  if (delivery.status === "DELIVERED") {
    throw new ConflictError(
      "This delivery has already been marked as delivered.",
      getMockSnapshot(),
      { code: "DELIVER_CONFLICT", claimedBy: delivery.volunteerName || null }
    );
  }
  if (delivery.status !== "CLAIMED") {
    throw new ValidationError("Only claimed pickups can be marked as delivered.");
  }
  if (claimedByRaw && delivery.volunteerName !== claimedByRaw.trim()) {
    throw new ConflictError(
      `Only claiming volunteer (${delivery.volunteerName}) can mark this delivery as DELIVERED.`,
      getMockSnapshot(),
      { code: "DELIVER_CONFLICT", claimedBy: delivery.volunteerName || null }
    );
  }

  const now = new Date().toISOString();
  delivery.status = "DELIVERED";
  delivery.updatedAt = now;
  delivery.version = (delivery.version ?? 1) + 1;

  appendActivity(db, {
    action: "DELIVERY_COMPLETED",
    message: `${delivery.volunteerName} delivered ${delivery.quantity} ${delivery.itemType} to ${delivery.shelterName}`,
    actor: delivery.volunteerName || "Volunteer",
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function updateMockDelivery(
  deliveryId: string,
  input: UpdateDeliveryInput
): AppStateSnapshot {
  const db = getDb();
  const delivery = db.deliveries.find((d) => d.id === deliveryId);
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }
  if (delivery.status === "DELIVERED") {
    throw new ValidationError("Completed deliveries cannot be edited.");
  }

  if (
    input.version !== undefined &&
    delivery.version !== undefined &&
    Number(input.version) !== delivery.version
  ) {
    throw new ConflictError(
      "Request was modified by another coordinator — refreshed.",
      getMockSnapshot(),
      { code: "VERSION_CONFLICT" }
    );
  }

  const oldCp = db.collectionPoints.find(
    (c) => c.id === delivery.collectionPointId
  );
  if (!oldCp) {
    throw new NotFoundError("Collection point not found.");
  }

  const targetCp = input.collectionPointId
    ? db.collectionPoints.find((c) => c.id === input.collectionPointId)
    : oldCp;
  if (!targetCp) {
    throw new NotFoundError("Target collection point not found.");
  }

  const actor = (input.actor || "Shelter Coordinator").trim();
  const now = new Date().toISOString();
  const oldQty = delivery.quantity;
  const newQty =
    input.quantity !== undefined ? Number(input.quantity) : delivery.quantity;

  if (!Number.isInteger(newQty) || newQty < 1 || newQty > 500) {
    throw new ValidationError("Quantity must be a whole number between 1 and 500.");
  }

  const targetAvailable =
    delivery.itemType === "blankets"
      ? targetCp.blanketsAvailable
      : targetCp.jacketsAvailable;

  if (delivery.status === "OPEN") {
    if (newQty > targetAvailable) {
      throw new ValidationError(
        `Cannot set quantity to ${newQty}; ${targetCp.name} only has ${targetAvailable} ${delivery.itemType} available.`
      );
    }
  } else if (delivery.status === "CLAIMED") {
    if (targetCp.id === oldCp.id) {
      const delta = newQty - oldQty;
      if (delta > 0 && targetAvailable < delta) {
        throw new ConflictError(
          `Cannot increase mid-route quantity by ${delta}; only ${targetAvailable} ${delivery.itemType} remaining at ${targetCp.name}.`,
          getMockSnapshot(),
          { code: "CLAIM_CONFLICT", hubStockInsufficient: true }
        );
      }
      if (delivery.itemType === "blankets") {
        oldCp.blanketsAvailable -= delta;
      } else {
        oldCp.jacketsAvailable -= delta;
      }
      oldCp.updatedAt = now;
    } else {
      if (targetAvailable < newQty) {
        throw new ConflictError(
          `Cannot reassign to ${targetCp.name}; only ${targetAvailable} ${delivery.itemType} available.`,
          getMockSnapshot(),
          { code: "CLAIM_CONFLICT", hubStockInsufficient: true }
        );
      }
      if (delivery.itemType === "blankets") {
        oldCp.blanketsAvailable += oldQty;
        targetCp.blanketsAvailable -= newQty;
      } else {
        oldCp.jacketsAvailable += oldQty;
        targetCp.jacketsAvailable -= newQty;
      }
      oldCp.updatedAt = now;
      targetCp.updatedAt = now;
    }
  }

  delivery.quantity = newQty;
  if (delivery.itemType === "blankets") {
    delivery.blanketsNeeded = newQty;
    delivery.jacketsNeeded = 0;
  } else {
    delivery.blanketsNeeded = 0;
    delivery.jacketsNeeded = newQty;
  }
  delivery.collectionPointId = targetCp.id;
  delivery.collectionPointName = targetCp.name;

  if (input.shelterName !== undefined) {
    const trimmed = input.shelterName.trim();
    if (!trimmed) {
      throw new ValidationError("Shelter name cannot be empty.");
    }
    delivery.shelterName = trimmed;
  }

  delivery.updatedAt = now;
  delivery.version = (delivery.version ?? 1) + 1;

  appendActivity(db, {
    action: "REQUEST_UPDATED",
    message: `Updated ${delivery.shelterName} (${delivery.status.toLowerCase()}): ${oldQty} → ${delivery.quantity} ${delivery.itemType} · ${targetCp.name}`,
    actor,
    deliveryId: delivery.id,
    collectionPointId: targetCp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function cancelMockDelivery(
  deliveryId: string,
  actorRaw = "Shelter Coordinator"
): AppStateSnapshot {
  const db = getDb();
  const idx = db.deliveries.findIndex((d) => d.id === deliveryId);
  if (idx === -1) {
    throw new NotFoundError("Delivery request not found.");
  }

  const delivery = db.deliveries[idx];
  if (delivery.status !== "OPEN") {
    throw new ConflictError(
      `Cannot cancel request: already ${delivery.status.toLowerCase()} by ${delivery.volunteerName || "a volunteer"}.`,
      getMockSnapshot(),
      {
        code: "CANCEL_CONFLICT",
        claimedBy: delivery.volunteerName || null,
      }
    );
  }

  db.deliveries.splice(idx, 1);
  appendActivity(db, {
    action: "REQUEST_CANCELLED",
    message: `Cancelled open request for ${delivery.quantity} ${delivery.itemType} to ${delivery.shelterName}`,
    actor: actorRaw.trim() || "Shelter Coordinator",
    deliveryId: delivery.id,
    collectionPointId: delivery.collectionPointId,
  });

  return getMockSnapshot();
}
