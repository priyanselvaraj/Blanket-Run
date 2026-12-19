export type ItemType = "blankets" | "jackets";

export type DeliveryStatus = "OPEN" | "CLAIMED" | "DELIVERED";

export interface CollectionPoint {
  id: string;
  name: string;
  location: string;
  blanketsAvailable: number;
  jacketsAvailable: number;
  updatedAt: string;
}

export interface Delivery {
  id: string;
  collectionPointId: string;
  collectionPointName: string;
  shelterName: string;
  itemType: ItemType;
  quantity: number;
  blanketsNeeded?: number;
  jacketsNeeded?: number;
  volunteerName: string;
  claimedAt?: string | null;
  status: DeliveryStatus;
  version?: number;
  createdAt: string;
  updatedAt: string;
}

export type ActivityAction =
  | "REQUEST_POSTED"
  | "PICKUP_CLAIMED"
  | "CONFLICT_BLOCKED"
  | "DELIVERY_COMPLETED"
  | "REQUEST_UPDATED"
  | "REQUEST_CANCELLED"
  | "SYSTEM_RESET";

export interface ActivityLogEntry {
  id: string;
  action: ActivityAction;
  message: string;
  actor: string;
  deliveryId?: string;
  collectionPointId?: string;
  timestamp: string;
}

export interface AppStateSnapshot {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  activityLog: ActivityLogEntry[];
  mode: "mock" | "aws";
  syncedAt: string;
}

export interface CreateDeliveryInput {
  collectionPointId: string;
  shelterName: string;
  itemType: ItemType;
  quantity: number;
  coordinatorName?: string;
}

export interface UpdateDeliveryInput {
  quantity?: number;
  collectionPointId?: string;
  shelterName?: string;
  version?: number;
  actor?: string;
}
