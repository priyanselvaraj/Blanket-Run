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
  volunteerName: string | null;
  status: DeliveryStatus;
  createdAt: string;
  updatedAt: string;
}
