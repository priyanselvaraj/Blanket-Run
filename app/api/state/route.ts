import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { getAppState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getAppState();
    return NextResponse.json({
      ...state,
      hubs: state.collectionPoints.map((cp) => ({
        hubId: cp.id,
        name: cp.name,
        location: cp.location,
        blanketsQty: cp.blanketsAvailable,
        jacketsQty: cp.jacketsAvailable,
        updatedAt: cp.updatedAt,
      })),
      requests: state.deliveries.map((d) => ({
        reqId: d.id,
        hubId: d.collectionPointId,
        hubName: d.collectionPointName,
        shelterName: d.shelterName,
        blanketsNeeded:
          d.blanketsNeeded ?? (d.itemType === "blankets" ? d.quantity : 0),
        jacketsNeeded:
          d.jacketsNeeded ?? (d.itemType === "jackets" ? d.quantity : 0),
        itemType: d.itemType,
        quantity: d.quantity,
        status: d.status,
        claimedBy: d.volunteerName || null,
        claimedAt: d.claimedAt ?? null,
        version: d.version ?? 1,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
