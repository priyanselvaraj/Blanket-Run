import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import {
  buildLogItem,
  ddb,
  json,
  parseBody,
  scanTable,
  TABLE_NAME,
  withCors,
} from "./_dynamo.mjs";
import { buildSeedItems } from "./_seedData.mjs";

export const handler = withCors(async (event) => {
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
    const { hubs, requests, logs } = buildSeedItems();

    // Remove existing REQ# (and optionally LOG#) items before restoring seed state
    const toDelete = existingItems.filter((item) => {
      if (item.PK?.startsWith("REQ#")) return true;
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

    const toPut = wipeLogs ? [...hubs, ...requests, ...logs] : [...hubs, ...requests];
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
          actor: "System",
          message: wipeLogs
            ? "Reset hubs, requests, and activity logs to seed state"
            : "Restored hubs and requests to seed state (LOG# history preserved)",
        }),
      })
    );

    return json(200, {
      ok: true,
      restoredHubs: hubs.length,
      restoredRequests: requests.length,
      logsPreserved: !wipeLogs,
    });
  } catch (error) {
    console.error("resetState error:", error);
    return json(500, { error: "Failed to reset BlanketRunTable state." });
  }
});
