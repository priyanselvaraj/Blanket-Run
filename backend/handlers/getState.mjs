import { json, logLambda, scanTable } from "./_dynamo.mjs";

export const handler = async (event) => {
  try {
    const items = await scanTable();

    const hubs = items
      .filter((i) => i.PK?.startsWith("HUB#") && i.SK === "META")
      .sort((a, b) => String(a.hubId).localeCompare(String(b.hubId)));

    const shelters = items
      .filter((i) => i.PK?.startsWith("SHELTER#") && i.SK === "META")
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

    const donations = items
      .filter((i) => i.PK?.startsWith("DONATION#") && i.SK === "META")
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    const requests = items
      .filter((i) => i.PK?.startsWith("REQ#") && i.SK === "META")
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

    const activityLog = items
      .filter((i) => i.PK?.startsWith("LOG#"))
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")))
      .slice(0, 200);

    return json(
      200,
      {
        hubs,
        shelters,
        donations,
        requests,
        activityLog,
        mode: "aws",
        syncedAt: new Date().toISOString(),
      },
      event
    );
  } catch (error) {
    logLambda("ERROR", "getState_failed", { message: error?.message });
    return json(500, { error: "Failed to load BlanketRunTable state" }, event);
  }
};
