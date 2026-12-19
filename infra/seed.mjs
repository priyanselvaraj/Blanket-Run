import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { buildSeedItems } from "../backend/handlers/_seedData.mjs";

const region = process.env.AWS_REGION || "ap-south-1";
const tableName = process.env.TABLE_NAME || "BlanketRunTable";
const isReset = process.argv.includes("--reset");
const wipeLogs = process.argv.includes("--wipe-logs");

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
  marshallOptions: { removeUndefinedValues: true },
});

async function scanAll() {
  const items = [];
  let exclusiveStartKey;
  do {
    const res = await ddb.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    if (res.Items) items.push(...res.Items);
    exclusiveStartKey = res.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
}

async function seed() {
  const { hubs, shelters, donations, requests, logs } = buildSeedItems();

  if (isReset) {
    console.log(
      `Resetting hubs, shelters, donations & requests in ${tableName} (${region}) [wipeLogs=${wipeLogs}]...`
    );
    const existing = await scanAll();
    const toDelete = existing.filter((item) => {
      if (item.PK?.startsWith("REQ#")) return true;
      if (wipeLogs && item.PK?.startsWith("LOG#")) return true;
      return false;
    });

    for (const item of toDelete) {
      await ddb.send(
        new DeleteCommand({
          TableName: tableName,
          Key: { PK: item.PK, SK: item.SK },
        })
      );
    }

    const toRestore = wipeLogs
      ? [...hubs, ...shelters, ...donations, ...requests, ...logs]
      : [...hubs, ...shelters, ...donations, ...requests];
    for (const Item of toRestore) {
      await ddb.send(new PutCommand({ TableName: tableName, Item }));
    }

    console.log(
      `Reset complete (${hubs.length} hubs, ${shelters.length} shelters, ${donations.length} donations, ${requests.length} requests restored; LOG# ${wipeLogs ? "wiped & re-seeded" : "preserved"}).`
    );
    return;
  }

  const allItems = [...hubs, ...shelters, ...donations, ...requests, ...logs];
  console.log(
    `Seeding ${hubs.length} hubs, ${shelters.length} shelters, ${donations.length} donations, ${requests.length} requests, and ${logs.length} logs into ${tableName} (${region})...`
  );

  for (const Item of allItems) {
    await ddb.send(
      new PutCommand({
        TableName: tableName,
        Item,
      })
    );
  }

  console.log("Seed complete.");
}

seed().catch((err) => {
  console.error("Failed to seed BlanketRunTable:", err);
  process.exit(1);
});
