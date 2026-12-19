import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { getApiBaseUrl, isClientMockMode } from "../lib/api-client";
import {
  createDemoSession,
  getAuthHeaders,
  isCognitoEnabled,
} from "../lib/auth";
import {
  listLocalUsers,
  loginLocalUser,
  registerLocalUser,
  updateLocalUserRole,
} from "../lib/auth-store";
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from "../lib/errors";
import { haversineDistanceKm } from "../lib/geo";
import {
  adjustMockInventory,
  cancelMockClaim,
  cancelMockDelivery,
  claimMockDelivery,
  createMockDelivery,
  createMockShelter,
  getMockSnapshot,
  markMockDelivered,
  recordMockDonation,
  resetMockStore,
  updateMockDelivery,
  updateMockShelter,
} from "../lib/mock-store";
import {
  authenticateRequest,
  issueSignedToken,
  requireRole,
  verifySignedToken,
} from "../lib/session";

describe("Blanket Run atomic lock, RBAC, shelters, inventory & analytics", () => {
  beforeEach(() => {
    resetMockStore(true);
  });

  it("pre-populates 4 hubs, 4 shelters, 2 donations, 4 mixed-status deliveries, and computed analytics", () => {
    const state = getMockSnapshot();
    assert.equal(state.collectionPoints.length, 4);
    assert.equal(state.shelters.length, 4);
    assert.equal(state.donations.length, 2);
    assert.equal(state.deliveries.length, 4);
    assert.equal(state.analytics.pendingRequests, 2);
    assert.equal(state.analytics.claimedPickups, 1);
    assert.equal(state.analytics.completedDeliveries, 1);
    assert.equal(state.analytics.totalBlanketsAvailable, 228);
    assert.equal(state.analytics.totalJacketsAvailable, 151);
  });

  it("blocks double-claiming the same open pickup and refreshes stock", () => {
    const before = getMockSnapshot();
    const target = before.deliveries.find((d) => d.id === "del-101")!;
    const hubBefore = before.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    )!;
    const startingBlankets = hubBefore.blanketsAvailable;

    const afterFirst = claimMockDelivery("del-101", "Rohan Verma", "idem-1");
    const claimed = afterFirst.deliveries.find((d) => d.id === "del-101");
    const hubAfter = afterFirst.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    );
    assert.equal(claimed?.status, "CLAIMED");
    assert.equal(claimed?.volunteerName, "Rohan Verma");
    assert.equal(hubAfter?.blanketsAvailable, startingBlankets - target.quantity);

    // Idempotent replay with same key & volunteer succeeds without double-deducting
    const replay = claimMockDelivery("del-101", "Rohan Verma", "idem-1");
    const hubReplay = replay.collectionPoints.find(
      (cp) => cp.id === target.collectionPointId
    );
    assert.equal(hubReplay?.blanketsAvailable, startingBlankets - target.quantity);

    // Second volunteer is blocked with 409 CLAIM_CONFLICT
    assert.throws(
      () => claimMockDelivery("del-101", "Ananya Gupta"),
      (err: unknown) => {
        assert.ok(err instanceof ConflictError);
        assert.equal(err.code, "CLAIM_CONFLICT");
        assert.equal(err.claimedBy, "Rohan Verma");
        assert.match(err.message, /already claimed by Rohan Verma/);
        assert.equal(err.snapshot?.activityLog[0].action, "CONFLICT_BLOCKED");
        return true;
      }
    );
  });

  it("blocks claim when available stock drops below requested quantity", () => {
    const created = createMockDelivery({
      collectionPointId: "cp-metro-hub",
      shelterName: "Sarai Kale Khan Shelter",
      itemType: "blankets",
      quantity: 70,
    });
    const secondReq = created.deliveries[0];

    claimMockDelivery(secondReq.id, "Kabir Mehta");

    assert.throws(
      () => claimMockDelivery("del-101", "Meera Joshi"),
      (err: unknown) =>
        err instanceof ConflictError && err.hubStockInsufficient === true
    );
  });

  it("supports releasing a claimed pickup and refunding hub stock atomically", () => {
    const before = getMockSnapshot();
    const hubBefore = before.collectionPoints.find(
      (c) => c.id === "cp-sector-14"
    )!;

    // Unauthorized volunteer cannot release Aarav Sharma's claim
    assert.throws(
      () => cancelMockClaim("del-103", "Rohan Verma", false),
      (err: unknown) => err instanceof ForbiddenError
    );

    const afterCancel = cancelMockClaim("del-103", "Aarav Sharma", false);
    const released = afterCancel.deliveries.find((d) => d.id === "del-103")!;
    const hubAfter = afterCancel.collectionPoints.find(
      (c) => c.id === "cp-sector-14"
    )!;
    assert.equal(released.status, "OPEN");
    assert.equal(released.volunteerName, "");
    assert.equal(hubAfter.blanketsAvailable, hubBefore.blanketsAvailable + 20);
  });

  it("supports coordinator create, mid-route edit, delivery completion, and cancel", () => {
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

    const afterDeliver = markMockDelivered("del-103");
    assert.equal(
      afterDeliver.deliveries.find((d) => d.id === "del-103")?.status,
      "DELIVERED"
    );

    assert.throws(
      () => cancelMockDelivery("del-103"),
      (err: unknown) => err instanceof ConflictError
    );
    const afterCancel = cancelMockDelivery("del-102");
    assert.equal(
      afterCancel.deliveries.some((d) => d.id === "del-102"),
      false
    );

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

  it("supports shelter management, inventory adjustments, negative-stock guard, donations, and geo distance", () => {
    const createdShelter = createMockShelter({
      name: "Lodhi Road Night Shelter",
      address: "Lodhi Colony Block 4, New Delhi",
      area: "Central Delhi",
      capacity: 110,
      lat: 28.5877,
      lng: 77.2249,
    });
    const added = createdShelter.shelters[0];
    assert.equal(added.name, "Lodhi Road Night Shelter");

    const updatedShelter = updateMockShelter(added.id, { capacity: 135 });
    assert.equal(
      updatedShelter.shelters.find((s) => s.id === added.id)?.capacity,
      135
    );

    const dist = haversineDistanceKm(28.6328, 77.2197, 28.5877, 77.2249);
    assert.ok(dist !== null && dist > 4 && dist < 6);

    // Prevent negative inventory
    assert.throws(
      () =>
        adjustMockInventory({
          collectionPointId: "cp-old-town",
          blanketsDelta: -100,
          jacketsDelta: 0,
        }),
      (err: unknown) => err instanceof ValidationError
    );

    const donated = recordMockDonation({
      collectionPointId: "cp-old-town",
      donorLabel: "Chandni Chowk Traders",
      itemType: "blankets",
      quantity: 25,
    });
    const oldTown = donated.collectionPoints.find((c) => c.id === "cp-old-town")!;
    assert.equal(oldTown.blanketsAvailable, 60);
    assert.equal(donated.analytics.totalBlanketsCollected, 273);
  });

  it("enforces HMAC-signed session tokens, expiry, 401/403 RBAC, and admin role management", () => {
    const { token, claims } = issueSignedToken({
      sub: "usr-rohan",
      name: "Rohan Verma",
      email: "rohan@blanketrun.in",
      role: "volunteer",
      provider: "local",
    });
    const verified = verifySignedToken(token);
    assert.equal(verified.role, claims.role);

    // Tampered token rejected
    assert.throws(
      () => verifySignedToken(`${token}tampered`),
      (err: unknown) => err instanceof UnauthorizedError
    );

    // Expired token rejected
    const expired = issueSignedToken({
      sub: "usr-rohan",
      name: "Rohan Verma",
      email: "rohan@blanketrun.in",
      role: "volunteer",
      provider: "local",
      ttlSeconds: -10,
    });
    assert.throws(
      () => verifySignedToken(expired.token),
      (err: unknown) => err instanceof UnauthorizedError
    );

    // Volunteer cannot pass coordinator role check
    const req = new Request("http://localhost:3000/api/requests", {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(authenticateRequest(req).role, "volunteer");
    assert.throws(
      () => requireRole(req, ["coordinator", "admin"]),
      (err: unknown) => err instanceof ForbiddenError
    );

    // Login wrong password returns 401 UnauthorizedError
    assert.throws(
      () =>
        loginLocalUser({
          email: "rohan@blanketrun.in",
          password: "wrong-password",
        }),
      (err: unknown) => err instanceof UnauthorizedError
    );

    // Self-registration cannot assign admin
    assert.throws(
      () =>
        registerLocalUser({
          name: "Attacker",
          email: "attacker@example.com",
          password: "password123",
          role: "admin",
        }),
      (err: unknown) => err instanceof ValidationError
    );

    // Admin can promote a user
    const uniqueEmail = `coord.${Date.now()}@blanketrun.in`;
    const created = registerLocalUser({
      name: "Neha Singh",
      email: uniqueEmail,
      password: "password123",
      role: "volunteer",
    });
    const promoted = updateLocalUserRole(created.user.id, "coordinator");
    assert.equal(promoted.role, "coordinator");
    assert.ok(listLocalUsers().some((u) => u.email === uniqueEmail));
  });

  it("switches cleanly between Mock Mode and Live AWS API Gateway URL", () => {
    const prevNextApi = process.env.NEXT_PUBLIC_API_BASE;
    const prevNextUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
    const prevUseMock = process.env.NEXT_PUBLIC_USE_MOCK;

    try {
      delete process.env.NEXT_PUBLIC_API_BASE;
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
      delete process.env.NEXT_PUBLIC_USE_MOCK;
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
      process.env.NEXT_PUBLIC_USE_MOCK = prevUseMock;
    }
  });

  it("supports optional Cognito detection and demo auth headers", () => {
    const prevPool = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
    try {
      delete process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
      assert.equal(isCognitoEnabled(), false);

      const vol = createDemoSession("volunteer");
      assert.equal(vol.role, "volunteer");
      assert.deepEqual(getAuthHeaders(vol), {
        "X-Actor-Id": vol.actorId,
      });

      process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID = "ap-south-1_DemoPool";
      assert.equal(isCognitoEnabled(), true);
    } finally {
      process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID = prevPool;
    }
  });

  it("enforces horizontal ownership on delivery completion and strict AWS mode separation", async () => {
    const { isMockMode } = await import("../lib/store");
    const { ConfigError } = await import("../lib/errors");

    // Non-owner volunteer cannot cancel or mark Aarav Sharma's claimed pickup delivered
    assert.throws(
      () => cancelMockClaim("del-103", "Someone Else", false),
      (err: unknown) => err instanceof ForbiddenError
    );
    assert.throws(
      () => markMockDelivered("del-103", "Someone Else", false),
      (err: unknown) => err instanceof ConflictError
    );

    // Owner or privileged coordinator can complete it
    const completed = markMockDelivered("del-103", "Aarav Sharma", false);
    assert.equal(
      completed.deliveries.find((d) => d.id === "del-103")?.status,
      "DELIVERED"
    );

    // Strict mode separation: APP_MODE=aws disables mock mode and throws ConfigError when reset or DynamoDB is called without AWS creds
    const prevAppMode = process.env.APP_MODE;
    try {
      process.env.APP_MODE = "aws";
      assert.equal(isMockMode(), false);
      const { resetDemoState } = await import("../lib/store");
      await assert.rejects(
        () => resetDemoState(false),
        (err: unknown) => err instanceof ConfigError
      );
    } finally {
      process.env.APP_MODE = prevAppMode;
    }
  });
});
