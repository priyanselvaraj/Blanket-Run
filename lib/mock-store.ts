import { computeImpactAnalytics } from "./analytics";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "./errors";
import { createSeedData } from "./seed";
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

interface MockDatabaseState {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  donations: Donation[];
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
  if (db.activityLog.length > 200) {
    db.activityLog.length = 200;
  }
  return logEntry;
}

export function getMockSnapshot(): AppStateSnapshot {
  const db = getDb();
  const collectionPoints = clone(db.collectionPoints);
  const shelters = clone(db.shelters);
  const donations = clone(db.donations);
  const deliveries = clone(db.deliveries);
  const activityLog = clone(db.activityLog);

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
    shelters: fresh.shelters,
    donations: fresh.donations,
    deliveries: fresh.deliveries,
    activityLog: wipeLogs ? fresh.activityLog : currentLogs,
    idempotencyKeys: {},
  };
  if (!wipeLogs) {
    appendActivity(globalThis.__blanketRunMockDb, {
      action: "SYSTEM_RESET",
      message: "Hubs, shelters, donations, and requests restored to seed state",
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

  const matchedShelter = input.shelterId
    ? db.shelters.find((s) => s.id === input.shelterId)
    : db.shelters.find(
        (s) => s.name.toLowerCase() === shelterName.toLowerCase()
      );

  const now = new Date().toISOString();
  const delivery: Delivery = {
    id: `del-${Date.now().toString().slice(-5)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`,
    collectionPointId: cp.id,
    collectionPointName: cp.name,
    shelterId: matchedShelter?.id ?? input.shelterId,
    shelterName: matchedShelter?.name ?? shelterName,
    shelterAddress: matchedShelter?.address ?? input.shelterAddress,
    itemType: input.itemType,
    quantity,
    blanketsNeeded: input.itemType === "blankets" ? quantity : 0,
    jacketsNeeded: input.itemType === "jackets" ? quantity : 0,
    volunteerName: "",
    claimedAt: null,
    deliveredAt: null,
    status: "OPEN",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  db.deliveries.unshift(delivery);
  appendActivity(db, {
    action: "REQUEST_POSTED",
    message: `Urgent request posted: ${quantity} ${input.itemType} from ${cp.name} for ${delivery.shelterName}`,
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

export function cancelMockClaim(
  deliveryId: string,
  actorNameRaw: string,
  isPrivileged = false
): AppStateSnapshot {
  const db = getDb();
  const delivery = db.deliveries.find((d) => d.id === deliveryId);
  if (!delivery) {
    throw new NotFoundError("Delivery request not found.");
  }

  if (delivery.status !== "CLAIMED") {
    throw new ConflictError(
      `Only CLAIMED pickups can be released (current status: ${delivery.status}).`,
      getMockSnapshot(),
      { code: "CLAIM_CANCEL_CONFLICT", claimedBy: delivery.volunteerName || null }
    );
  }

  const actorName = actorNameRaw.trim();
  if (!isPrivileged && delivery.volunteerName !== actorName) {
    throw new ForbiddenError(
      `Only ${delivery.volunteerName} or a coordinator can cancel this claim.`
    );
  }

  const cp = db.collectionPoints.find((c) => c.id === delivery.collectionPointId);
  if (!cp) {
    throw new NotFoundError("Collection point not found.");
  }

  const now = new Date().toISOString();
  if (delivery.itemType === "blankets") {
    cp.blanketsAvailable += delivery.quantity;
  } else {
    cp.jacketsAvailable += delivery.quantity;
  }
  cp.updatedAt = now;

  const previousVolunteer = delivery.volunteerName;
  delivery.status = "OPEN";
  delivery.volunteerName = "";
  delivery.claimedAt = null;
  delivery.updatedAt = now;
  delivery.version = (delivery.version ?? 1) + 1;

  appendActivity(db, {
    action: "CLAIM_CANCELLED",
    message: `${actorName || previousVolunteer} released claim on ${delivery.quantity} ${delivery.itemType} for ${delivery.shelterName} (stock refunded to ${cp.name})`,
    actor: actorName || previousVolunteer,
    deliveryId: delivery.id,
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function markMockDelivered(
  deliveryId: string,
  claimedByRaw?: string,
  isPrivileged = false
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
  if (
    !isPrivileged &&
    claimedByRaw &&
    delivery.volunteerName !== claimedByRaw.trim()
  ) {
    throw new ConflictError(
      `Only claiming volunteer (${delivery.volunteerName}) can mark this delivery as DELIVERED.`,
      getMockSnapshot(),
      { code: "DELIVER_CONFLICT", claimedBy: delivery.volunteerName || null }
    );
  }

  const now = new Date().toISOString();
  delivery.status = "DELIVERED";
  delivery.deliveredAt = now;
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

export function createMockShelter(
  input: CreateShelterInput,
  actor = "Shelter Coordinator"
): AppStateSnapshot {
  const db = getDb();
  const name = input.name.trim();
  const address = input.address.trim();
  const area = input.area.trim();
  const capacity = Number(input.capacity);

  if (!name || name.length < 2) {
    throw new ValidationError("Shelter name must be at least 2 characters.");
  }
  if (!address || address.length < 5) {
    throw new ValidationError("Shelter street address is required.");
  }
  if (!area) {
    throw new ValidationError("District/area is required.");
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000) {
    throw new ValidationError("Capacity must be an integer between 1 and 5000.");
  }

  const duplicate = db.shelters.find(
    (s) => s.name.toLowerCase() === name.toLowerCase()
  );
  if (duplicate) {
    throw new ConflictError(`Shelter '${name}' is already registered.`, getMockSnapshot(), {
      code: "SHELTER_EXISTS",
    });
  }

  const now = new Date().toISOString();
  const shelter: Shelter = {
    id: `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    address,
    area,
    capacity,
    notes: input.notes?.trim() || undefined,
    lat: input.lat !== undefined && Number.isFinite(input.lat) ? input.lat : undefined,
    lng: input.lng !== undefined && Number.isFinite(input.lng) ? input.lng : undefined,
    createdAt: now,
    updatedAt: now,
  };

  db.shelters.unshift(shelter);
  appendActivity(db, {
    action: "SHELTER_REGISTERED",
    message: `Registered shelter: ${name} (${area}, capacity ${capacity})`,
    actor,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function updateMockShelter(
  shelterId: string,
  input: UpdateShelterInput,
  actor = "Shelter Coordinator"
): AppStateSnapshot {
  const db = getDb();
  const shelter = db.shelters.find((s) => s.id === shelterId);
  if (!shelter) {
    throw new NotFoundError("Shelter not found.");
  }

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) throw new ValidationError("Shelter name cannot be empty.");
    shelter.name = trimmed;
  }
  if (input.address !== undefined) {
    const trimmed = input.address.trim();
    if (!trimmed) throw new ValidationError("Shelter address cannot be empty.");
    shelter.address = trimmed;
  }
  if (input.area !== undefined) {
    const trimmed = input.area.trim();
    if (!trimmed) throw new ValidationError("Shelter area cannot be empty.");
    shelter.area = trimmed;
  }
  if (input.capacity !== undefined) {
    const cap = Number(input.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 5000) {
      throw new ValidationError("Capacity must be an integer between 1 and 5000.");
    }
    shelter.capacity = cap;
  }
  if (input.notes !== undefined) {
    shelter.notes = input.notes.trim() || undefined;
  }
  if (input.lat !== undefined && Number.isFinite(input.lat)) {
    shelter.lat = input.lat;
  }
  if (input.lng !== undefined && Number.isFinite(input.lng)) {
    shelter.lng = input.lng;
  }

  shelter.updatedAt = new Date().toISOString();
  appendActivity(db, {
    action: "SHELTER_UPDATED",
    message: `Updated shelter details for ${shelter.name}`,
    actor,
    timestamp: shelter.updatedAt,
  });

  return getMockSnapshot();
}

export function adjustMockInventory(input: AdjustInventoryInput): AppStateSnapshot {
  const db = getDb();
  const cp = db.collectionPoints.find((c) => c.id === input.collectionPointId);
  if (!cp) {
    throw new NotFoundError("Collection hub not found.");
  }

  const blanketsDelta = Number(input.blanketsDelta || 0);
  const jacketsDelta = Number(input.jacketsDelta || 0);
  if (
    !Number.isInteger(blanketsDelta) ||
    !Number.isInteger(jacketsDelta) ||
    (blanketsDelta === 0 && jacketsDelta === 0)
  ) {
    throw new ValidationError(
      "Specify non-zero integer adjustments for blankets or jackets."
    );
  }

  if (cp.blanketsAvailable + blanketsDelta < 0) {
    throw new ValidationError(
      `Cannot reduce blankets below 0 at ${cp.name} (available: ${cp.blanketsAvailable}).`
    );
  }
  if (cp.jacketsAvailable + jacketsDelta < 0) {
    throw new ValidationError(
      `Cannot reduce jackets below 0 at ${cp.name} (available: ${cp.jacketsAvailable}).`
    );
  }

  const now = new Date().toISOString();
  cp.blanketsAvailable += blanketsDelta;
  cp.jacketsAvailable += jacketsDelta;
  cp.updatedAt = now;

  appendActivity(db, {
    action: "INVENTORY_ADDED",
    message: `Inventory adjusted at ${cp.name}: ${blanketsDelta >= 0 ? `+${blanketsDelta}` : blanketsDelta} blankets, ${jacketsDelta >= 0 ? `+${jacketsDelta}` : jacketsDelta} jackets${input.reason ? ` (${input.reason})` : ""}`,
    actor: input.actor || "Shelter Coordinator",
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}

export function recordMockDonation(input: RecordDonationInput): AppStateSnapshot {
  const db = getDb();
  const cp = db.collectionPoints.find((c) => c.id === input.collectionPointId);
  if (!cp) {
    throw new NotFoundError("Collection hub not found.");
  }

  const donorLabel = input.donorLabel.trim();
  const quantity = Number(input.quantity);
  if (!donorLabel) {
    throw new ValidationError("Donor name or organization is required.");
  }
  if (input.itemType !== "blankets" && input.itemType !== "jackets") {
    throw new ValidationError("Item type must be 'blankets' or 'jackets'.");
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2000) {
    throw new ValidationError("Donation quantity must be an integer between 1 and 2000.");
  }

  const now = new Date().toISOString();
  if (input.itemType === "blankets") {
    cp.blanketsAvailable += quantity;
  } else {
    cp.jacketsAvailable += quantity;
  }
  cp.updatedAt = now;

  const donation: Donation = {
    id: `don-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    collectionPointId: cp.id,
    collectionPointName: cp.name,
    donorLabel,
    itemType: input.itemType,
    quantity,
    notes: input.notes?.trim() || undefined,
    recordedBy: input.recordedBy || "Shelter Coordinator",
    createdAt: now,
  };

  db.donations.unshift(donation);
  appendActivity(db, {
    action: "DONATION_RECORDED",
    message: `Donation recorded from ${donorLabel}: +${quantity} ${input.itemType} at ${cp.name}`,
    actor: donation.recordedBy,
    collectionPointId: cp.id,
    timestamp: now,
  });

  return getMockSnapshot();
}
