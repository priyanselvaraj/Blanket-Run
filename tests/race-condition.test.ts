import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { getApiBaseUrl, isClientMockMode } from "../lib/api-client";
import {
  createDemoSession,
  getAuthHeaders,
  isCognitoEnabled,
} from "../lib/auth";
import { loginLocalUser, registerLocalUser } from "../lib/auth-store";
import { ConflictError, ValidationError } from "../lib/errors";
import {
  cancelMockDelivery,
  claimMockDelivery,
  createMockDelivery,
  getMockSnapshot,
  markMockDelivered,
  resetMockStore,
  updateMockDelivery,
} from "../lib/mock-store";

describe("Blanket Run atomic mock store & race-condition protection", () => {
  beforeEach(() => {
    resetMockStore();
  });

  it("pre-populates 4 Indian winter collection points and 4 mixed-status deliveries", () => {
    const state = getMockSnapshot();
    assert.equal(state.collectionPoints.length, 4);
    assert.equal(state.deliveries.length, 4);

    const statuses = new Set(state.deliveries.map((d) => d.status));
    assert.equal(statuses.has("OPEN"), true);
    assert.equal(statuses.has("CLAIMED"), true);
    assert.equal(statuses.has("DELIVERED"), true);
  });

  it("blocks double-claiming the same open pickup and refreshes stock", () => {
    const before = getMockSnapshot();
    const target = before.deliveries.find((d) => d.id === "del-101");
    assert.ok(target);
    assert.equal(target.status, "OPEN");

    const hubBefore = before.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    );
    assert.ok(hubBefore);
    const startingBlankets = hubBefore.blanketsAvailable;

    // Volunteer 1 claims successfully
    const afterFirst = claimMockDelivery("del-101", "Rohan Verma");
    const claimed = afterFirst.deliveries.find((d) => d.id === "del-101");
    const hubAfter = afterFirst.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    );
    assert.equal(claimed?.status, "CLAIMED");
    assert.equal(claimed?.volunteerName, "Rohan Verma");
    assert.equal(hubAfter?.blanketsAvailable, startingBlankets - target.quantity);

    // Volunteer 2 tries to claim the exact same delivery from a stale second tab
    assert.throws(
      () => claimMockDelivery("del-101", "Ananya Gupta"),
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.equal(err.code, "CLAIM_CONFLICT");
        assert.equal(err.claimedBy, "Rohan Verma");
        assert.match(err.message, /already claimed by Rohan Verma/);
        assert.ok(err.snapshot);
        const latestLog = err.snapshot.activityLog[0];
        assert.equal(latestLog.action, "CONFLICT_BLOCKED");
        return true;
      }
    );

    // Stock was NOT decremented twice
    const finalState = getMockSnapshot();
    const hubFinal = finalState.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    );
    assert.equal(hubFinal?.blanketsAvailable, startingBlankets - target.quantity);
  });

  it("blocks claim when available stock drops below requested quantity", () => {
    // Central Metro Hub starts with 85 blankets; del-101 asks for 25 blankets.
    // Create another request for 70 blankets (<= 85) from the same hub.
    const created = createMockDelivery({
      collectionPointId: "cp-metro-hub",
      shelterName: "Sarai Kale Khan Shelter",
      itemType: "blankets",
      quantity: 70,
    });
    const secondReq = created.deliveries[0];

    // Claiming the 70-blanket request leaves 15 blankets at Central Metro Hub.
    claimMockDelivery(secondReq.id, "Kabir Mehta");

    // Now claiming del-101 (25 blankets) must fail atomic stock check (15 < 25).
    assert.throws(
      () => claimMockDelivery("del-101", "Meera Joshi"),
      (err: unknown) => err instanceof ConflictError
    );
  });

  it("supports coordinator create, mid-route quantity edit, delivery completion, and cancel", () => {
    // Edit claimed del-103 quantity mid-route from 20 -> 25 blankets (delta +5)
    const before = getMockSnapshot();
    const sector14Before = before.collectionPoints.find(
      (c) => c.id === "cp-sector-14"
    )!;
    const afterEdit = updateMockDelivery("del-103", { quantity: 25 });
    const sector14After = afterEdit.collectionPoints.find(
      (c) => c.id === "cp-sector-14"
    )!;
    assert.equal(
      sector14After.blanketsAvailable,
      sector14Before.blanketsAvailable - 5
    );

    // Mark claimed delivery as DELIVERED
    const afterDeliver = markMockDelivered("del-103");
    assert.equal(
      afterDeliver.deliveries.find((d) => d.id === "del-103")?.status,
      "DELIVERED"
    );

    // Cannot cancel a claimed/delivered request, can cancel an OPEN request
    assert.throws(
      () => cancelMockDelivery("del-103"),
      (err: unknown) => err instanceof ConflictError
    );
    const afterCancel = cancelMockDelivery("del-102");
    assert.equal(
      afterCancel.deliveries.some((d) => d.id === "del-102"),
      false
    );

    // Reject invalid quantity
    assert.throws(
      () =>
        createMockDelivery({
          collectionPointId: "cp-old-town",
          shelterName: "Test Shelter",
          itemType: "jackets",
          quantity: 0,
        }),
      (err: unknown) => err instanceof ValidationError
    );
  });

  it("switches cleanly between Mock Mode and Live AWS API Gateway URL", () => {
    const prevNextApi = process.env.NEXT_PUBLIC_API_BASE;
    const prevNextUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

    try {
      delete process.env.NEXT_PUBLIC_API_BASE;
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
      assert.equal(isClientMockMode(), true);

      process.env.NEXT_PUBLIC_API_BASE = "<your-api-gateway-url>";
      assert.equal(getApiBaseUrl(), "");
      assert.equal(isClientMockMode(), true);

      process.env.NEXT_PUBLIC_API_BASE =
        "https://abc123.execute-api.ap-south-1.amazonaws.com/";
      assert.equal(
        getApiBaseUrl(),
        "https://abc123.execute-api.ap-south-1.amazonaws.com"
      );
      assert.equal(isClientMockMode(), false);
    } finally {
      process.env.NEXT_PUBLIC_API_BASE = prevNextApi;
      process.env.NEXT_PUBLIC_API_BASE_URL = prevNextUrl;
    }
  });

  it("supports optional Cognito detection and 1-click Demo role auth headers", () => {
    const prevPool = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
    try {
      delete process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
      assert.equal(isCognitoEnabled(), false);

      const vol = createDemoSession("volunteer");
      assert.equal(vol.role, "volunteer");
      assert.deepEqual(getAuthHeaders(vol), {
        Authorization: `Bearer ${vol.token}`,
        "X-Actor-Id": vol.actorId,
        "X-Actor-Role": "volunteer",
      });

      const coord = createDemoSession("coordinator");
      assert.equal(coord.role, "coordinator");
      assert.equal(getAuthHeaders(coord)["X-Actor-Role"], "coordinator");

      process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID = "ap-south-1_DemoPool";
      assert.equal(isCognitoEnabled(), true);
    } finally {
      process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID = prevPool;
    }
  });

  it("registers and authenticates local volunteer & coordinator accounts", () => {
    const seeded = loginLocalUser({
      email: "rohan@blanketrun.in",
      password: "volunteer123",
    });
    assert.equal(seeded.user.name, "Rohan Verma");
    assert.equal(seeded.user.role, "volunteer");

    const uniqueEmail = `ananya.${Date.now()}@blanketrun.in`;
    const registered = registerLocalUser({
      name: "Ananya Gupta",
      email: uniqueEmail,
      password: "winterpass",
      role: "coordinator",
    });
    assert.equal(registered.user.role, "coordinator");

    const loggedIn = loginLocalUser({
      email: uniqueEmail,
      password: "winterpass",
    });
    assert.equal(loggedIn.user.name, "Ananya Gupta");

    assert.throws(
      () =>
        registerLocalUser({
          name: "Duplicate",
          email: uniqueEmail,
          password: "winterpass",
          role: "volunteer",
        }),
      (err: unknown) => err instanceof ConflictError
    );

    assert.throws(
      () =>
        loginLocalUser({
          email: uniqueEmail,
          password: "wrong-password",
        }),
      (err: unknown) => err instanceof ValidationError
    );
  });
});
