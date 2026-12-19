import { computeImpactAnalytics } from "./analytics";
import { ConfigError } from "./errors";
import {
  adjustDynamoInventory,
  cancelDynamoClaim,
  cancelDynamoDelivery,
  claimDynamoDelivery,
  createDynamoDelivery,
  createDynamoShelter,
  getDynamoSnapshot,
  markDynamoDelivered,
  recordDynamoDonation,
  updateDynamoDelivery,
  updateDynamoShelter,
} from "./dynamo-store";
import { logStructured } from "./logger";
import {
  adjustMockInventory,
  cancelMockClaim,
  cancelMockDelivery,
  claimMockDelivery,
  createMockDelivery,
  createMockShelter,
  getMockSnapshot,
  markMockDelivered,
  recordMockDonation,
  resetMockStore,
  updateMockDelivery,
  updateMockShelter,
} from "./mock-store";
import type {
  ActivityAction,
  AdjustInventoryInput,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  CreateShelterInput,
  Delivery,
  RecordDonationInput,
  UpdateDeliveryInput,
  UpdateShelterInput,
} from "./types";

function getConfiguredApiBaseUrl(): string {
  const raw = (
    process.env.NEXT_PUBLIC_API_BASE ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ""
  ).trim();
  if (
    !raw ||
    raw.includes("<your-api-gateway-url>") ||
    raw.includes("<api-gateway-url>")
  ) {
    return "";
  }
  return raw.replace(/\/+$/, "");
}

/**
 * Strict mode separation:
 * - AWS PRODUCTION: when APP_MODE === "aws" or NEXT_PUBLIC_USE_MOCK === "false" or NEXT_PUBLIC_API_BASE is set.
 *   Never falls back silently to Mock Mode.
 * - LOCAL DEVELOPMENT: mock mode when neither AWS flag nor API URL is set.
 */
export function isMockMode(): boolean {
  if (getConfiguredApiBaseUrl()) return false;
  if (process.env.APP_MODE === "aws") return false;
  if (process.env.NEXT_PUBLIC_USE_MOCK === "false") return false;
  return true;
}

function mapGatewayHub(raw: Record<string, unknown>): CollectionPoint {
  return {
    id: String(raw.hubId || raw.id || ""),
    name: String(raw.name || ""),
    location: String(raw.location || ""),
    blanketsAvailable: Number(raw.blanketsQty ?? raw.blanketsAvailable ?? 0),
    jacketsAvailable: Number(raw.jacketsQty ?? raw.jacketsAvailable ?? 0),
    lat: raw.lat !== undefined ? Number(raw.lat) : undefined,
    lng: raw.lng !== undefined ? Number(raw.lng) : undefined,
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

function mapGatewayRequest(raw: Record<string, unknown>): Delivery {
  const blankets = Number(raw.blanketsNeeded ?? 0);
  const jackets = Number(raw.jacketsNeeded ?? 0);
  const itemType =
    raw.itemType === "jackets" || (jackets > 0 && blankets === 0)
      ? "jackets"
      : "blankets";
  const quantity =
    raw.quantity !== undefined ? Number(raw.quantity) : blankets + jackets;

  return {
    id: String(raw.reqId || raw.id || ""),
    collectionPointId: String(raw.hubId || raw.collectionPointId || ""),
    collectionPointName: String(raw.hubName || raw.collectionPointName || ""),
    shelterId: raw.shelterId ? String(raw.shelterId) : undefined,
    shelterName: String(raw.shelterName || ""),
    shelterAddress: raw.shelterAddress
      ? String(raw.shelterAddress)
      : undefined,
    itemType,
    quantity,
    blanketsNeeded: blankets,
    jacketsNeeded: jackets,
    volunteerName: String(raw.claimedBy || raw.volunteerName || ""),
    claimedAt: raw.claimedAt ? String(raw.claimedAt) : null,
    deliveredAt: raw.deliveredAt ? String(raw.deliveredAt) : null,
    status: (raw.status as Delivery["status"]) || "OPEN",
    version: raw.version !== undefined ? Number(raw.version) : 1,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

function mapGatewayLog(raw: Record<string, unknown>) {
  const rawType = String(raw.type || raw.action || "REQUEST_POSTED");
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
    id: String(raw.id || raw.SK || `log-${Math.random()}`),
    action: actionMap[rawType] ?? "REQUEST_POSTED",
    message: String(raw.message || ""),
    actor: String(raw.actor || "System"),
    deliveryId: raw.reqId ? String(raw.reqId) : undefined,
    collectionPointId: raw.hubId ? String(raw.hubId) : undefined,
    timestamp: String(raw.timestamp || new Date().toISOString()),
  };
}

async function getGatewayInitialState(
  baseUrl: string
): Promise<AppStateSnapshot> {
  const res = await fetch(`${baseUrl}/state`, { cache: "no-store" });
  if (!res.ok) {
    throw new ConfigError(
      `AWS API Gateway at ${baseUrl} returned HTTP ${res.status}.`
    );
  }
  const data = (await res.json()) as {
    hubs?: Array<Record<string, unknown>>;
    collectionPoints?: Array<Record<string, unknown>>;
    shelters?: AppStateSnapshot["shelters"];
    donations?: AppStateSnapshot["donations"];
    requests?: Array<Record<string, unknown>>;
    deliveries?: Array<Record<string, unknown>>;
    activityLog?: Array<Record<string, unknown>>;
  };

  const collectionPoints = (data.hubs ?? data.collectionPoints ?? []).map(
    mapGatewayHub
  );
  const deliveries = (data.requests ?? data.deliveries ?? []).map(
    mapGatewayRequest
  );
  const shelters = data.shelters ?? [];
  const donations = data.donations ?? [];
  const activityLog = (data.activityLog ?? []).map(mapGatewayLog);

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

export async function getAppState(): Promise<AppStateSnapshot> {
  if (isMockMode()) {
    return getMockSnapshot();
  }
  const apiBaseUrl = getConfiguredApiBaseUrl();
  if (apiBaseUrl) {
    try {
      return await getGatewayInitialState(apiBaseUrl);
    } catch (err) {
      logStructured("ERROR", "aws_gateway_unreachable", {
        message: err instanceof Error ? err.message : "Unknown error",
      });
      throw err instanceof ConfigError
        ? err
        : new ConfigError(
            "AWS API Gateway is unreachable. Check NEXT_PUBLIC_API_BASE."
          );
    }
  }
  return getDynamoSnapshot();
}

export async function createDeliveryRequest(
  input: CreateDeliveryInput
): Promise<AppStateSnapshot> {
  return isMockMode() ? createMockDelivery(input) : createDynamoDelivery(input);
}

export async function claimDeliveryPickup(
  deliveryId: string,
  volunteerName: string,
  idempotencyKey?: string
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? claimMockDelivery(deliveryId, volunteerName, idempotencyKey)
    : claimDynamoDelivery(deliveryId, volunteerName, idempotencyKey);
}

export async function cancelClaimedPickup(
  deliveryId: string,
  actorName: string,
  isPrivileged = false
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? cancelMockClaim(deliveryId, actorName, isPrivileged)
    : cancelDynamoClaim(deliveryId, actorName, isPrivileged);
}

export async function completeDelivery(
  deliveryId: string,
  claimedBy?: string,
  isPrivileged = false
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? markMockDelivered(deliveryId, claimedBy, isPrivileged)
    : markDynamoDelivered(deliveryId, claimedBy, isPrivileged);
}

export async function updateDeliveryRequest(
  deliveryId: string,
  input: UpdateDeliveryInput
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? updateMockDelivery(deliveryId, input)
    : updateDynamoDelivery(deliveryId, input);
}

export async function cancelDeliveryRequest(
  deliveryId: string,
  actor?: string
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? cancelMockDelivery(deliveryId, actor)
    : cancelDynamoDelivery(deliveryId, actor);
}

export async function registerShelter(
  input: CreateShelterInput,
  actor?: string
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? createMockShelter(input, actor)
    : createDynamoShelter(input, actor);
}

export async function editShelter(
  shelterId: string,
  input: UpdateShelterInput,
  actor?: string
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? updateMockShelter(shelterId, input, actor)
    : updateDynamoShelter(shelterId, input, actor);
}

export async function adjustHubInventory(
  input: AdjustInventoryInput
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? adjustMockInventory(input)
    : adjustDynamoInventory(input);
}

export async function recordHubDonation(
  input: RecordDonationInput
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? recordMockDonation(input)
    : recordDynamoDonation(input);
}

export async function resetDemoState(
  wipeLogs = false
): Promise<AppStateSnapshot> {
  if (!isMockMode()) {
    throw new ConfigError(
      "Demo reset is disabled in AWS production mode via this endpoint."
    );
  }
  return resetMockStore(wipeLogs);
}
