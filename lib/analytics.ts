import type {
  ActivityLogEntry,
  CollectionPoint,
  Delivery,
  ImpactAnalytics,
  Shelter,
} from "./types";

export function computeImpactAnalytics(params: {
  collectionPoints: CollectionPoint[];
  deliveries: Delivery[];
  shelters: Shelter[];
  activityLog: ActivityLogEntry[];
}): ImpactAnalytics {
  const { collectionPoints, deliveries, shelters, activityLog } = params;

  const totalBlanketsAvailable = collectionPoints.reduce(
    (sum, cp) => sum + cp.blanketsAvailable,
    0
  );
  const totalJacketsAvailable = collectionPoints.reduce(
    (sum, cp) => sum + cp.jacketsAvailable,
    0
  );

  let totalBlanketsReserved = 0;
  let totalJacketsReserved = 0;
  let totalBlanketsDistributed = 0;
  let totalJacketsDistributed = 0;
  let pendingRequests = 0;
  let claimedPickups = 0;
  let completedDeliveries = 0;

  const volunteers = new Set<string>();
  const supportedShelterNames = new Set<string>(shelters.map((s) => s.name));

  for (const d of deliveries) {
    if (d.shelterName) {
      supportedShelterNames.add(d.shelterName);
    }
    const blankets =
      d.blanketsNeeded ?? (d.itemType === "blankets" ? d.quantity : 0);
    const jackets =
      d.jacketsNeeded ?? (d.itemType === "jackets" ? d.quantity : 0);

    if (d.status === "OPEN") {
      pendingRequests += 1;
    } else if (d.status === "CLAIMED") {
      claimedPickups += 1;
      totalBlanketsReserved += blankets;
      totalJacketsReserved += jackets;
      if (d.volunteerName) volunteers.add(d.volunteerName);
    } else if (d.status === "DELIVERED") {
      completedDeliveries += 1;
      totalBlanketsDistributed += blankets;
      totalJacketsDistributed += jackets;
      if (d.volunteerName) volunteers.add(d.volunteerName);
    }
  }

  const totalBlanketsCollected =
    totalBlanketsAvailable + totalBlanketsReserved + totalBlanketsDistributed;
  const totalJacketsCollected =
    totalJacketsAvailable + totalJacketsReserved + totalJacketsDistributed;

  const conflictsBlocked = activityLog.filter(
    (a) => a.action === "CONFLICT_BLOCKED"
  ).length;

  return {
    totalBlanketsCollected,
    totalBlanketsAvailable,
    totalBlanketsReserved,
    totalBlanketsDistributed,
    totalJacketsCollected,
    totalJacketsAvailable,
    totalJacketsReserved,
    totalJacketsDistributed,
    activeVolunteers: volunteers.size,
    sheltersSupported: supportedShelterNames.size,
    pendingRequests,
    claimedPickups,
    completedDeliveries,
    conflictsBlocked,
  };
}
