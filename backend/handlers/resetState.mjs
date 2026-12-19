import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import {
  buildLogItem,
  ddb,
  getActorContext,
  json,
  logLambda,
  parseBody,
  scanTable,
  TABLE_NAME,
  withCors,
} from "./_dynamo.mjs";
import { buildSeedItems } from "./_seedData.mjs";

export const handler = withCors(async (event) => {
  const actorCtx = getActorContext(event);
  if (process.env.REQUIRE_VERIFIED_AUTH === "true") {
    if (!actorCtx.verified) {
      return json(401, { error: "Authentication required." });
    }
    if (actorCtx.role !== "coordinator" && actorCtx.role !== "admin") {
      return json(403, { error: "Coordinator or Admin role required." });
    }
  } else if (actorCtx.verified && actorCtx.role === "volunteer") {
    return json(403, { error: "Coordinator or Admin role required." });
  }

  let body = {};
  if (event?.body) {
    try {
      body = parseBody(event);
    } catch {
      return json(400, { error: "Invalid JSON request body." });
    }
  }

  const wipeLogs = Boolean(body.wipeLogs);

  try {
    const existingItems = await scanTable();
    const { hubs, shelters, donations, requests, logs } = buildSeedItems();

    // Remove existing REQ#, SHELTER#, DONATION# (and optionally LOG#) items before restoring seed state
    const toDelete = existingItems.filter((item) => {
      if (
        item.PK?.startsWith("REQ#") ||
        item.PK?.startsWith("SHELTER#") ||
        item.PK?.startsWith("DONATION#")
      ) {
        return true;
      }
      if (wipeLogs && item.PK?.startsWith("LOG#")) return true;
      return false;
    });

    await Promise.all(
      toDelete.map((item) =>
        ddb.send(
          new DeleteCommand({
            TableName: TABLE_NAME,
            Key: { PK: item.PK, SK: item.SK },
          })
        )
      )
    );

    const baseRestore = [...hubs, ...shelters, ...donations, ...requests];
    const toPut = wipeLogs ? [...baseRestore, ...logs] : baseRestore;
    await Promise.all(
      toPut.map((Item) =>
        ddb.send(
          new PutCommand({
            TableName: TABLE_NAME,
            Item,
          })
        )
      )
    );

    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: buildLogItem({
          type: "SYSTEM_RESET",
          actor: actorCtx.actorId || "System",
          message: wipeLogs
            ? "Reset hubs, shelters, donations, requests, and activity logs to seed state"
            : "Restored hubs, shelters, donations, and requests to seed state (LOG# history preserved)",
        }),
      })
    );

    return json(200, {
      ok: true,
      restoredHubs: hubs.length,
      restoredShelters: shelters.length,
      restoredDonations: donations.length,
      restoredRequests: requests.length,
      logsPreserved: !wipeLogs,
    });
  } catch (error) {
    logLambda("ERROR", "resetState_failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return json(500, { error: "Failed to reset BlanketRunTable state." });
  }
});
