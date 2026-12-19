import { getAuthHeaders } from "./auth";
import type {
  ActivityAction,
  ActivityLogEntry,
  AppStateSnapshot,
  CollectionPoint,
  CreateDeliveryInput,
  Delivery,
  UpdateDeliveryInput,
} from "./types";

export class ClientConflictError extends Error {
  readonly state?: AppStateSnapshot;
  readonly claimedBy?: string | null;
  constructor(
    message: string,
    state?: AppStateSnapshot,
    claimedBy?: string | null
  ) {
    super(message);
    this.name = "ClientConflictError";
    this.state = state;
    this.claimedBy = claimedBy;
  }
}

const SNAPSHOT_STORAGE_KEY = "blanket_run_snapshot_v1";

export function getApiBaseUrl(): string {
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

export function isClientMockMode(): boolean {
  return !getApiBaseUrl();
}

function getEndpointPrefix(): string {
  const awsUrl = getApiBaseUrl();
  return awsUrl || "/api";
}

function cacheSnapshot(snapshot: AppStateSnapshot) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedSnapshot(): AppStateSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AppStateSnapshot) : null;
  } catch {
    return null;
  }
}

function mapHub(raw: Record<string, unknown>): CollectionPoint {
  return {
    id: String(raw.hubId || raw.id || ""),
    name: String(raw.name || ""),
    location: String(raw.location || ""),
    blanketsAvailable: Number(raw.blanketsQty ?? raw.blanketsAvailable ?? 0),
    jacketsAvailable: Number(raw.jacketsQty ?? raw.jacketsAvailable ?? 0),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

function mapRequest(raw: Record<string, unknown>): Delivery {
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

function mapLog(raw: Record<string, unknown>): ActivityLogEntry {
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
    deliveryId: raw.reqId
      ? String(raw.reqId)
      : raw.deliveryId
      ? String(raw.deliveryId)
      : undefined,
    collectionPointId: raw.hubId
      ? String(raw.hubId)
      : raw.collectionPointId
      ? String(raw.collectionPointId)
      : undefined,
    timestamp: String(raw.timestamp || new Date().toISOString()),
  };
}

function normalizeSnapshot(
  raw: Record<string, unknown>,
  fallbackMode: "mock" | "aws"
): AppStateSnapshot {
  const rawHubs = (raw.hubs ?? raw.collectionPoints ?? []) as Array<
    Record<string, unknown>
  >;
  const rawReqs = (raw.requests ?? raw.deliveries ?? []) as Array<
    Record<string, unknown>
  >;
  const rawLogs = (raw.activityLog ?? []) as Array<Record<string, unknown>>;

  const snapshot: AppStateSnapshot = {
    collectionPoints: rawHubs.map(mapHub),
    deliveries: rawReqs.map(mapRequest),
    activityLog: rawLogs.map(mapLog),
    mode: (raw.mode as "mock" | "aws") || fallbackMode,
    syncedAt: String(raw.syncedAt || new Date().toISOString()),
  };
  cacheSnapshot(snapshot);
  return snapshot;
}

export async function fetchAppState(): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const res = await fetch(`${prefix}/state`, { cache: "no-store" });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `State fetch failed (${res.status})`)
    );
  }
  return normalizeSnapshot(data, isClientMockMode() ? "mock" : "aws");
}

export async function createDelivery(
  input: CreateDeliveryInput
): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const blanketsNeeded = input.itemType === "blankets" ? input.quantity : 0;
  const jacketsNeeded = input.itemType === "jackets" ? input.quantity : 0;

  const res = await fetch(`${prefix}/requests`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify({
      hubId: input.collectionPointId,
      collectionPointId: input.collectionPointId,
      shelterName: input.shelterName,
      itemType: input.itemType,
      quantity: input.quantity,
      blanketsNeeded,
      jacketsNeeded,
      coordinatorName: input.coordinatorName,
    }),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Create failed (${res.status})`)
    );
  }
  return fetchAppState();
}

export async function claimDelivery(
  deliveryId: string,
  volunteerName: string
): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const idempotencyKey = `claim-${deliveryId}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const res = await fetch(
    `${prefix}/requests/${encodeURIComponent(deliveryId)}/claim`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        volunteerId: volunteerName,
        volunteerName,
        idempotencyKey,
      }),
    }
  );
  const data = (await res.json()) as Record<string, unknown>;

  if (res.status === 409) {
    const claimedBy = data.claimedBy ? String(data.claimedBy) : null;
    const hubInsufficient = Boolean(data.hubStockInsufficient);
    const conflictMsg = claimedBy
      ? `Blocked by atomic lock — already claimed by ${claimedBy}`
      : hubInsufficient
      ? "Blocked by atomic lock — insufficient hub stock at collection point"
      : String(
          data.message ||
            "Blocked by atomic lock — request is no longer open"
        );

    let refreshed: AppStateSnapshot | undefined;
    try {
      refreshed = await fetchAppState();
    } catch {
      if (data.state) {
        refreshed = normalizeSnapshot(
          data.state as Record<string, unknown>,
          isClientMockMode() ? "mock" : "aws"
        );
      }
    }
    throw new ClientConflictError(conflictMsg, refreshed, claimedBy);
  }

  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Claim failed (${res.status})`)
    );
  }

  return fetchAppState();
}

export async function deliverPickup(
  deliveryId: string,
  claimedBy?: string
): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const res = await fetch(
    `${prefix}/requests/${encodeURIComponent(deliveryId)}/deliver`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ claimedBy, volunteerId: claimedBy }),
    }
  );
  const data = (await res.json()) as Record<string, unknown>;

  if (res.status === 409) {
    const refreshed = await fetchAppState().catch(() => undefined);
    throw new ClientConflictError(
      String(
        data.message ||
          "Blocked by atomic lock — delivery state changed concurrently"
      ),
      refreshed
    );
  }

  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Deliver failed (${res.status})`)
    );
  }

  return fetchAppState();
}

export async function updateDelivery(
  deliveryId: string,
  input: UpdateDeliveryInput & { itemType?: "blankets" | "jackets" }
): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const blanketsNeeded =
    input.quantity !== undefined && input.itemType !== "jackets"
      ? input.quantity
      : input.quantity !== undefined
      ? 0
      : undefined;
  const jacketsNeeded =
    input.quantity !== undefined && input.itemType === "jackets"
      ? input.quantity
      : input.quantity !== undefined
      ? 0
      : undefined;

  const res = await fetch(`${prefix}/requests`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify({
      reqId: deliveryId,
      hubId: input.collectionPointId,
      collectionPointId: input.collectionPointId,
      quantity: input.quantity,
      blanketsNeeded,
      jacketsNeeded,
      shelterName: input.shelterName,
      version: input.version,
      actor: input.actor || "Shelter Coordinator",
    }),
  });
  const data = (await res.json()) as Record<string, unknown>;

  if (res.status === 409) {
    const refreshed = await fetchAppState().catch(() => undefined);
    throw new ClientConflictError(
      String(
        data.message ||
          "Version or stock conflict detected — latest state refreshed"
      ),
      refreshed
    );
  }

  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Update failed (${res.status})`)
    );
  }

  return fetchAppState();
}

export async function cancelDelivery(
  deliveryId: string,
  actor = "Shelter Coordinator"
): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const res = await fetch(
    `${prefix}/requests/${encodeURIComponent(deliveryId)}?actor=${encodeURIComponent(actor)}`,
    {
      method: "DELETE",
      headers: { ...getAuthHeaders() },
    }
  );
  const data = (await res.json()) as Record<string, unknown>;

  if (res.status === 409) {
    const refreshed = await fetchAppState().catch(() => undefined);
    throw new ClientConflictError(
      String(data.message || "Cannot cancel — already claimed"),
      refreshed
    );
  }

  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Cancel failed (${res.status})`)
    );
  }

  return fetchAppState();
}

export async function resetDemo(wipeLogs = false): Promise<AppStateSnapshot> {
  const prefix = getEndpointPrefix();
  const res = await fetch(`${prefix}/reset`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...getAuthHeaders(),
    },
    body: JSON.stringify({ wipeLogs }),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      String(data.message || data.error || `Reset failed (${res.status})`)
    );
  }
  return fetchAppState();
}
