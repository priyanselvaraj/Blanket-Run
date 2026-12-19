import { json, scanTable } from "./_dynamo.mjs";

export const handler = async (event) => {
  try {
    const items = await scanTable();

    const hubs = items
      .filter((i) => i.PK?.startsWith("HUB#") && i.SK === "META")
      .sort((a, b) => String(a.hubId).localeCompare(String(b.hubId)));

    const requests = items
      .filter((i) => i.PK?.startsWith("REQ#") && i.SK === "META")
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

    const activityLog = items
      .filter((i) => i.PK?.startsWith("LOG#"))
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")))
      .slice(0, 100);

    return json(
      200,
      {
        hubs,
        requests,
        activityLog,
        mode: "aws",
        syncedAt: new Date().toISOString(),
      },
      event
    );
  } catch (error) {
    console.error("getState error:", error);
    return json(500, { error: "Failed to load BlanketRunTable state" }, event);
  }
};
