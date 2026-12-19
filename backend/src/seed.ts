import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { CollectionPoint, Delivery } from "./types";

const region = process.env.AWS_REGION || "ap-south-1";
const collectionPointsTable =
  process.env.COLLECTION_POINTS_TABLE || "CollectionPoints";
const deliveriesTable = process.env.DELIVERIES_TABLE || "Deliveries";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
  marshallOptions: { removeUndefinedValues: true },
});

const now = new Date();
const minutesAgo = (mins: number) =>
  new Date(now.getTime() - mins * 60_000).toISOString();

const seedCollectionPoints: CollectionPoint[] = [
  {
    id: "cp-metro-hub",
    name: "Central Metro Hub",
    location: "Rajiv Chowk Gate 3, New Delhi",
    blanketsAvailable: 85,
    jacketsAvailable: 42,
    updatedAt: minutesAgo(45),
  },
  {
    id: "cp-campus-union",
    name: "Campus Student Union",
    location: "North Campus Lawn, Delhi University",
    blanketsAvailable: 60,
    jacketsAvailable: 55,
    updatedAt: minutesAgo(30),
  },
  {
    id: "cp-sector-14",
    name: "Community Hall Sector 14",
    location: "Sector 14 Market, Gurugram",
    blanketsAvailable: 48,
    jacketsAvailable: 30,
    updatedAt: minutesAgo(22),
  },
  {
    id: "cp-old-town",
    name: "Old Town Drop-off",
    location: "Chandni Chowk Dharmashala, Old Delhi",
    blanketsAvailable: 35,
    jacketsAvailable: 24,
    updatedAt: minutesAgo(15),
  },
];

const seedDeliveries: Delivery[] = [
  {
    id: "del-101",
    collectionPointId: "cp-metro-hub",
    collectionPointName: "Central Metro Hub",
    shelterName: "Rain Basera Night Shelter #4 (ISBT)",
    itemType: "blankets",
    quantity: 25,
    volunteerName: null,
    status: "OPEN",
    createdAt: minutesAgo(40),
    updatedAt: minutesAgo(40),
  },
  {
    id: "del-102",
    collectionPointId: "cp-campus-union",
    collectionPointName: "Campus Student Union",
    shelterName: "Yamuna Pushta Winter Camp",
    itemType: "jackets",
    quantity: 18,
    volunteerName: null,
    status: "OPEN",
    createdAt: minutesAgo(28),
    updatedAt: minutesAgo(28),
  },
  {
    id: "del-103",
    collectionPointId: "cp-sector-14",
    collectionPointName: "Community Hall Sector 14",
    shelterName: "Nizamuddin Overpass Shelter",
    itemType: "blankets",
    quantity: 20,
    volunteerName: "Aarav Sharma",
    status: "CLAIMED",
    createdAt: minutesAgo(55),
    updatedAt: minutesAgo(18),
  },
  {
    id: "del-104",
    collectionPointId: "cp-old-town",
    collectionPointName: "Old Town Drop-off",
    shelterName: "AIIMS Attendant Winter Tent",
    itemType: "jackets",
    quantity: 15,
    volunteerName: "Priya Nair",
    status: "DELIVERED",
    createdAt: minutesAgo(120),
    updatedAt: minutesAgo(10),
  },
];

async function seed() {
  console.log(
    `Seeding tables (${collectionPointsTable}, ${deliveriesTable}) in ${region}...`
  );

  for (const cp of seedCollectionPoints) {
    await ddb.send(
      new PutCommand({
        TableName: collectionPointsTable,
        Item: cp,
      })
    );
  }

  for (const delivery of seedDeliveries) {
    await ddb.send(
      new PutCommand({
        TableName: deliveriesTable,
        Item: delivery,
      })
    );
  }

  console.log(
    `Seeded ${seedCollectionPoints.length} collection points and ${seedDeliveries.length} shelter deliveries.`
  );
}

seed().catch((error) => {
  console.error("Failed to seed Blanket Run DynamoDB tables:", error);
  process.exit(1);
});
