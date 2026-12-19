export type ItemType = "blankets" | "jackets";

export type DeliveryStatus = "OPEN" | "CLAIMED" | "DELIVERED";

export interface CollectionPoint {
  id: string;
  name: string;
  location: string;
  blanketsAvailable: number;
  jacketsAvailable: number;
  blanketsCollected?: number;
  jacketsCollected?: number;
  lat?: number;
  lng?: number;
  updatedAt: string;
}

export interface Shelter {
  id: string;
  name: string;
  address: string;
  area: string;
  capacity: number;
  notes?: string;
  lat?: number;
  lng?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Donation {
  id: string;
  collectionPointId: string;
  collectionPointName: string;
  donorLabel: string;
  itemType: ItemType;
  quantity: number;
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface Delivery {
  id: string;
  collectionPointId: string;
  collectionPointName: string;
  shelterId?: string;
  shelterName: string;
  shelterAddress?: string;
  itemType: ItemType;
  quantity: number;
  blanketsNeeded?: number;
  jacketsNeeded?: number;
  volunteerName: string;
  claimedAt?: string | null;
  deliveredAt?: string | null;
  status: DeliveryStatus;
  version?: number;
  createdAt: string;
  updatedAt: string;
}

export type ActivityAction =
  | "REQUEST_POSTED"
  | "PICKUP_CLAIMED"
  | "CLAIM_CANCELLED"
  | "CONFLICT_BLOCKED"
  | "DELIVERY_COMPLETED"
  | "REQUEST_UPDATED"
  | "REQUEST_CANCELLED"
  | "SHELTER_REGISTERED"
  | "SHELTER_UPDATED"
  | "INVENTORY_ADDED"
  | "DONATION_RECORDED"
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

export interface ImpactAnalytics {
  totalBlanketsCollected: number;
  totalBlanketsAvailable: number;
  totalBlanketsReserved: number;
  totalBlanketsDistributed: number;
  totalJacketsCollected: number;
  totalJacketsAvailable: number;
  totalJacketsReserved: number;
  totalJacketsDistributed: number;
  activeVolunteers: number;
  sheltersSupported: number;
  pendingRequests: number;
  claimedPickups: number;
  completedDeliveries: number;
  conflictsBlocked: number;
}

export interface AppStateSnapshot {
  collectionPoints: CollectionPoint[];
  shelters: Shelter[];
  donations: Donation[];
  deliveries: Delivery[];
  activityLog: ActivityLogEntry[];
  analytics: ImpactAnalytics;
  mode: "mock" | "aws";
  syncedAt: string;
}

export interface CreateDeliveryInput {
  collectionPointId: string;
  shelterId?: string;
  shelterName: string;
  shelterAddress?: string;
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

export interface CreateShelterInput {
  name: string;
  address: string;
  area: string;
  capacity: number;
  notes?: string;
  lat?: number;
  lng?: number;
}

export interface UpdateShelterInput {
  name?: string;
  address?: string;
  area?: string;
  capacity?: number;
  notes?: string;
  lat?: number;
  lng?: number;
}

export interface RecordDonationInput {
  collectionPointId: string;
  donorLabel: string;
  itemType: ItemType;
  quantity: number;
  notes?: string;
  recordedBy?: string;
}

export interface AdjustInventoryInput {
  collectionPointId: string;
  blanketsDelta: number;
  jacketsDelta: number;
  reason?: string;
  actor?: string;
}
