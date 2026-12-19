import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/session";
import { createDeliveryRequest, updateDeliveryRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const claims = requireRole(request, ["coordinator", "admin"]);
    const body = await request.json();
    const reqId = (body.reqId || body.id || "").toString().trim();

    if (reqId) {
      const blanketsNeeded =
        body.blanketsNeeded !== undefined
          ? Number(body.blanketsNeeded)
          : undefined;
      const jacketsNeeded =
        body.jacketsNeeded !== undefined
          ? Number(body.jacketsNeeded)
          : undefined;
      const derivedQty =
        body.quantity !== undefined
          ? Number(body.quantity)
          : (blanketsNeeded ?? 0) + (jacketsNeeded ?? 0);

      const state = await updateDeliveryRequest(reqId, {
        quantity: derivedQty > 0 ? derivedQty : undefined,
        collectionPointId: body.hubId || body.collectionPointId,
        shelterName: body.shelterName,
        version: body.version !== undefined ? Number(body.version) : undefined,
        actor: claims.name,
      });
      return NextResponse.json(state);
    }

    const blankets = Number(body.blanketsNeeded ?? 0);
    const jackets = Number(body.jacketsNeeded ?? 0);
    const itemType =
      body.itemType ?? (jackets > blankets ? "jackets" : "blankets");
    const quantity =
      body.quantity !== undefined ? Number(body.quantity) : blankets + jackets;

    const state = await createDeliveryRequest({
      collectionPointId: String(body.hubId || body.collectionPointId || ""),
      shelterId: body.shelterId ? String(body.shelterId) : undefined,
      shelterName: String(body.shelterName || ""),
      shelterAddress: body.shelterAddress
        ? String(body.shelterAddress)
        : undefined,
      itemType,
      quantity,
      coordinatorName: claims.name,
    });
    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
