import {
  cancelDynamoDelivery,
  claimDynamoDelivery,
  createDynamoDelivery,
  getDynamoSnapshot,
  markDynamoDelivered,
  updateDynamoDelivery,
} from "./dynamo-store";
import {
  cancelMockDelivery,
  claimMockDelivery,
  createMockDelivery,
  getMockSnapshot,
  markMockDelivered,
  resetMockStore,
  updateMockDelivery,
} from "./mock-store";
import type {
  ActivityAction,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  Delivery,
  UpdateDeliveryInput,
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

export function isMockMode(): boolean {
  if (getConfiguredApiBaseUrl()) {
    return false;
  }
  if (process.env.NEXT_PUBLIC_USE_MOCK === "false") {
    return false;
  }
  return true;
}

function mapGatewayHub(raw: Record<string, unknown>): CollectionPoint {
  return {
    id: String(raw.hubId || raw.id || ""),
    name: String(raw.name || ""),
    location: String(raw.location || ""),
    blanketsAvailable: Number(raw.blanketsQty ?? raw.blanketsAvailable ?? 0),
    jacketsAvailable: Number(raw.jacketsQty ?? raw.jacketsAvailable ?? 0),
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
    shelterName: String(raw.shelterName || ""),
    itemType,
    quantity,
    blanketsNeeded: blankets,
    jacketsNeeded: jackets,
    volunteerName: String(raw.claimedBy || raw.volunteerName || ""),
    claimedAt: raw.claimedAt ? String(raw.claimedAt) : null,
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
    DELIVERED: "DELIVERY_COMPLETED",
    DELIVERY_COMPLETED: "DELIVERY_COMPLETED",
    CONFLICT_BLOCKED: "CONFLICT_BLOCKED",
    REQUEST_POSTED: "REQUEST_POSTED",
    REQUEST_UPDATED: "REQUEST_UPDATED",
    REQUEST_CANCELLED: "REQUEST_CANCELLED",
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
  try {
    const res = await fetch(`${baseUrl}/state`, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`API Gateway returned ${res.status}`);
    }
    const data = (await res.json()) as {
      hubs?: Array<Record<string, unknown>>;
      collectionPoints?: Array<Record<string, unknown>>;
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
    const activityLog = (data.activityLog ?? []).map(mapGatewayLog);

    return {
      collectionPoints,
      deliveries,
      activityLog,
      mode: "aws",
      syncedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn("SSR fetch from NEXT_PUBLIC_API_BASE failed:", err);
    return {
      collectionPoints: [],
      deliveries: [],
      activityLog: [],
      mode: "aws",
      syncedAt: new Date().toISOString(),
    };
  }
}

export async function getAppState(): Promise<AppStateSnapshot> {
  if (isMockMode()) {
    return getMockSnapshot();
  }
  const apiBaseUrl = getConfiguredApiBaseUrl();
  if (apiBaseUrl) {
    return getGatewayInitialState(apiBaseUrl);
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
    : claimDynamoDelivery(deliveryId, volunteerName);
}

export async function completeDelivery(
  deliveryId: string,
  claimedBy?: string
): Promise<AppStateSnapshot> {
  return isMockMode()
    ? markMockDelivered(deliveryId, claimedBy)
    : markDynamoDelivered(deliveryId);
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

export async function resetDemoState(
  wipeLogs = false
): Promise<AppStateSnapshot> {
  if (isMockMode()) {
    return resetMockStore(wipeLogs);
  }
  return getAppState();
}
