import type { ActivityLogEntry, CollectionPoint, Delivery } from "./types";

export function createSeedData(now = new Date()): {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  activityLog: ActivityLogEntry[];
} {
  const ts = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * 60_000).toISOString();

  const collectionPoints: CollectionPoint[] = [
    {
      id: "cp-metro-hub",
      name: "Central Metro Hub",
      location: "Rajiv Chowk Gate 3, New Delhi",
      blanketsAvailable: 85,
      jacketsAvailable: 42,
      updatedAt: ts(45),
    },
    {
      id: "cp-campus-union",
      name: "Campus Student Union",
      location: "North Campus Lawn, Delhi University",
      blanketsAvailable: 60,
      jacketsAvailable: 55,
      updatedAt: ts(30),
    },
    {
      id: "cp-sector-14",
      name: "Community Hall Sector 14",
      location: "Sector 14 Market, Gurugram",
      blanketsAvailable: 48,
      jacketsAvailable: 30,
      updatedAt: ts(22),
    },
    {
      id: "cp-old-town",
      name: "Old Town Drop-off",
      location: "Chandni Chowk Dharmashala, Old Delhi",
      blanketsAvailable: 35,
      jacketsAvailable: 24,
      updatedAt: ts(15),
    },
  ];

  const deliveries: Delivery[] = [
    {
      id: "del-101",
      collectionPointId: "cp-metro-hub",
      collectionPointName: "Central Metro Hub",
      shelterName: "Rain Basera Night Shelter #4 (ISBT)",
      itemType: "blankets",
      quantity: 25,
      blanketsNeeded: 25,
      jacketsNeeded: 0,
      volunteerName: "",
      claimedAt: null,
      status: "OPEN",
      version: 1,
      createdAt: ts(40),
      updatedAt: ts(40),
    },
    {
      id: "del-102",
      collectionPointId: "cp-campus-union",
      collectionPointName: "Campus Student Union",
      shelterName: "Yamuna Pushta Winter Camp",
      itemType: "jackets",
      quantity: 18,
      blanketsNeeded: 0,
      jacketsNeeded: 18,
      volunteerName: "",
      claimedAt: null,
      status: "OPEN",
      version: 1,
      createdAt: ts(28),
      updatedAt: ts(28),
    },
    {
      id: "del-103",
      collectionPointId: "cp-sector-14",
      collectionPointName: "Community Hall Sector 14",
      shelterName: "Nizamuddin Overpass Shelter",
      itemType: "blankets",
      quantity: 20,
      blanketsNeeded: 20,
      jacketsNeeded: 0,
      volunteerName: "Aarav Sharma",
      claimedAt: ts(18),
      status: "CLAIMED",
      version: 2,
      createdAt: ts(55),
      updatedAt: ts(18),
    },
    {
      id: "del-104",
      collectionPointId: "cp-old-town",
      collectionPointName: "Old Town Drop-off",
      shelterName: "AIIMS Attendant Winter Tent",
      itemType: "jackets",
      quantity: 15,
      blanketsNeeded: 0,
      jacketsNeeded: 15,
      volunteerName: "Priya Nair",
      claimedAt: ts(45),
      status: "DELIVERED",
      version: 3,
      createdAt: ts(120),
      updatedAt: ts(10),
    },
  ];

  const activityLog: ActivityLogEntry[] = [
    {
      id: "act-1",
      action: "DELIVERY_COMPLETED",
      message: "Priya Nair delivered 15 jackets to AIIMS Attendant Winter Tent",
      actor: "Priya Nair",
      deliveryId: "del-104",
      collectionPointId: "cp-old-town",
      timestamp: ts(10),
    },
    {
      id: "act-2",
      action: "PICKUP_CLAIMED",
      message:
        "Aarav Sharma claimed 20 blankets from Community Hall Sector 14 for Nizamuddin Overpass Shelter",
      actor: "Aarav Sharma",
      deliveryId: "del-103",
      collectionPointId: "cp-sector-14",
      timestamp: ts(18),
    },
    {
      id: "act-3",
      action: "REQUEST_POSTED",
      message:
        "Urgent request posted: 18 jackets from Campus Student Union for Yamuna Pushta Winter Camp",
      actor: "Shelter Coordinator",
      deliveryId: "del-102",
      collectionPointId: "cp-campus-union",
      timestamp: ts(28),
    },
    {
      id: "act-4",
      action: "REQUEST_POSTED",
      message:
        "Urgent request posted: 25 blankets from Central Metro Hub for Rain Basera Night Shelter #4 (ISBT)",
      actor: "Shelter Coordinator",
      deliveryId: "del-101",
      collectionPointId: "cp-metro-hub",
      timestamp: ts(40),
    },
  ];

  return { collectionPoints, deliveries, activityLog };
}
