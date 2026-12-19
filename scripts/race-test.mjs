import assert from "node:assert/strict";

const BASE = (
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.API_BASE ||
  "http://localhost:3000/api"
).replace(/\/+$/, "");

async function getJson(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body };
}

async function resolveLocalAuthTokens() {
  if (!BASE.endsWith("/api")) {
    return {
      volAHeader: process.env.RACE_AUTH_TOKEN
        ? { Authorization: `Bearer ${process.env.RACE_AUTH_TOKEN}` }
        : {},
      volBHeader: process.env.RACE_AUTH_TOKEN
        ? { Authorization: `Bearer ${process.env.RACE_AUTH_TOKEN}` }
        : {},
      coordHeader: process.env.RACE_AUTH_TOKEN
        ? { Authorization: `Bearer ${process.env.RACE_AUTH_TOKEN}` }
        : {},
    };
  }

  const [loginA, loginCoord, demoB] = await Promise.all([
    getJson(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "rohan@blanketrun.in",
        password: "volunteer123",
      }),
    }),
    getJson(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "meera@blanketrun.in",
        password: "coordinator123",
      }),
    }),
    getJson(`${BASE}/auth/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "volunteer", name: "RaceTester-Beta" }),
    }),
  ]);

  assert.equal(loginA.status, 200, "Failed to sign in Volunteer A");
  assert.equal(loginCoord.status, 200, "Failed to sign in Coordinator");
  assert.equal(demoB.status, 200, "Failed to sign in Volunteer B");

  return {
    volAHeader: { Authorization: `Bearer ${loginA.body.token}` },
    volBHeader: { Authorization: `Bearer ${demoB.body.token}` },
    coordHeader: { Authorization: `Bearer ${loginCoord.body.token}` },
  };
}

async function run() {
  console.log(`Target API: ${BASE}`);
  const { volAHeader, volBHeader, coordHeader } = await resolveLocalAuthTokens();

  // 1. Load initial state and find an OPEN request
  const stateRes = await getJson(`${BASE}/state`);
  assert.equal(stateRes.status, 200, `GET /state failed with ${stateRes.status}`);

  const hubs = stateRes.body.hubs || stateRes.body.collectionPoints || [];
  let requests = stateRes.body.requests || stateRes.body.deliveries || [];
  let targetReq = requests.find((r) => r.status === "OPEN");

  if (!targetReq) {
    assert.ok(hubs.length > 0, "No hubs found in /state");
    const hub = hubs[0];
    const hubId = hub.hubId || hub.id;
    const createRes = await getJson(`${BASE}/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...coordHeader },
      body: JSON.stringify({
        hubId,
        shelterName: "Race Test Temporary Shelter",
        blanketsNeeded: 5,
        jacketsNeeded: 0,
      }),
    });
    assert.equal(createRes.status, 201, "Failed to create temporary OPEN request");
    const refreshed = await getJson(`${BASE}/state`);
    requests = refreshed.body.requests || refreshed.body.deliveries || [];
    targetReq = requests.find((r) => r.status === "OPEN");
  }

  assert.ok(targetReq, "Expected at least one OPEN request to race on");

  const reqId = targetReq.reqId || targetReq.id;
  const hubId = targetReq.hubId || targetReq.collectionPointId;
  const blanketsNeeded = Number(
    targetReq.blanketsNeeded ??
      (targetReq.itemType === "blankets" ? targetReq.quantity : 0)
  );
  const jacketsNeeded = Number(
    targetReq.jacketsNeeded ??
      (targetReq.itemType === "jackets" ? targetReq.quantity : 0)
  );

  const hubBefore = hubs.find((h) => (h.hubId || h.id) === hubId);
  assert.ok(hubBefore, `Hub ${hubId} not found`);
  const startBlankets = Number(hubBefore.blanketsQty ?? hubBefore.blanketsAvailable);
  const startJackets = Number(hubBefore.jacketsQty ?? hubBefore.jacketsAvailable);

  console.log(
    `Racing two parallel claims on ${reqId} (hub=${hubId}, blankets=${blanketsNeeded}, jackets=${jacketsNeeded})...`
  );

  // 2. Fire two parallel POST /requests/{reqId}/claim calls
  const [resA, resB] = await Promise.all([
    getJson(`${BASE}/requests/${encodeURIComponent(reqId)}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...volAHeader },
      body: JSON.stringify({
        volunteerId: "RaceTester-Alpha",
        idempotencyKey: `race-a-${Date.now()}`,
      }),
    }),
    getJson(`${BASE}/requests/${encodeURIComponent(reqId)}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...volBHeader },
      body: JSON.stringify({
        volunteerId: "RaceTester-Beta",
        idempotencyKey: `race-b-${Date.now()}`,
      }),
    }),
  ]);

  const statuses = [resA.status, resB.status].sort((a, b) => a - b);
  console.log("Parallel response statuses:", statuses);
  assert.deepEqual(
    statuses,
    [200, 409],
    `Expected exactly one 200 and one 409, got ${JSON.stringify(statuses)}`
  );

  const winner = resA.status === 200 ? "RaceTester-Alpha" : "RaceTester-Beta";
  const loserRes = resA.status === 409 ? resA : resB;

  assert.equal(
    loserRes.body.error,
    "CLAIM_CONFLICT",
    `Expected 409 error 'CLAIM_CONFLICT', got ${JSON.stringify(loserRes.body)}`
  );
  assert.equal(
    loserRes.body.claimedBy,
    winner,
    `Expected 409 claimedBy to equal winner '${winner}'`
  );
  console.log("409 payload verified:", loserRes.body);

  // 3. Verify hub stock was decremented exactly ONCE
  const afterState = await getJson(`${BASE}/state`);
  assert.equal(afterState.status, 200);
  const afterHubs = afterState.body.hubs || afterState.body.collectionPoints || [];
  const afterReqs = afterState.body.requests || afterState.body.deliveries || [];

  const hubAfter = afterHubs.find((h) => (h.hubId || h.id) === hubId);
  const reqAfter = afterReqs.find((r) => (r.reqId || r.id) === reqId);

  assert.equal(reqAfter.status, "CLAIMED");
  assert.equal(reqAfter.claimedBy || reqAfter.volunteerName, winner);
  assert.equal(
    Number(hubAfter.blanketsQty ?? hubAfter.blanketsAvailable),
    startBlankets - blanketsNeeded,
    "Blankets stock must be decremented exactly once"
  );
  assert.equal(
    Number(hubAfter.jacketsQty ?? hubAfter.jacketsAvailable),
    startJackets - jacketsNeeded,
    "Jackets stock must be decremented exactly once"
  );

  console.log(
    "PASS: Atomic lock allowed 1 winner and blocked 1 duplicate claim; stock decremented once."
  );

  // Restore hubs/requests unless --no-reset was passed
  if (!process.argv.includes("--no-reset")) {
    await fetch(`${BASE}/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...coordHeader },
      body: JSON.stringify({ wipeLogs: false }),
    });
    console.log("State reset (activity log preserved).");
  }
}

run().catch((err) => {
  console.error("RACE TEST FAILED:", err);
  process.exit(1);
});
