import { describe, expect, it } from "vitest";
import {
  ApiError,
  apiClient,
  getAuthToken,
  isOfflineOrTransientError,
  setAuthToken,
} from "../api";
import { resolveActiveMemberIdentity } from "../approvals-quorum";
import { MOCK_ORDERS } from "../mock-data";

describe("Section 3 security, auth & validation fixes", () => {
  it("distinguishes 4xx client errors from transient/network failures", () => {
    expect(isOfflineOrTransientError(new ApiError("Bad input", 400))).toBe(false);
    expect(isOfflineOrTransientError(new ApiError("Unauthorized", 401))).toBe(false);
    expect(isOfflineOrTransientError(new ApiError("Forbidden", 403))).toBe(false);
    expect(isOfflineOrTransientError(new ApiError("Not found", 404))).toBe(false);
    expect(isOfflineOrTransientError(new ApiError("Conflict", 409))).toBe(false);

    expect(isOfflineOrTransientError(new ApiError("Server error", 503))).toBe(true);
    expect(isOfflineOrTransientError(new ApiError("Network error", 0))).toBe(true);
    expect(isOfflineOrTransientError(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("validates mobile numbers and issues demo auth tokens on createAuthSession", async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };
    try {
      setAuthToken(null);
      await expect(
        apiClient.createAuthSession({
          role: "member",
          mobileNumber: "12345",
        })
      ).rejects.toThrow(/10-digit/i);

      const session = await apiClient.createAuthSession({
        role: "member",
        mobileNumber: "+91 9823011223",
      });
      expect(session.role).toBe("member");
      expect(session.memberId).toBe("22222222-2222-4222-8222-000000000002");
      expect(session.accessToken.split(".")).toHaveLength(3);
      expect(getAuthToken()).toBe(session.accessToken);

      setAuthToken(null);
      expect(getAuthToken()).toBeNull();
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it("resolves active member identity from role, auth token claims, and demo accounts", async () => {
    const checkerSession = await apiClient.createAuthSession({
      role: "quality_checker",
    });
    const checkerIdentity = resolveActiveMemberIdentity({
      role: "quality_checker",
      authToken: checkerSession.accessToken,
    });
    expect(checkerIdentity.canonicalRole).toBe("checker");
    expect(checkerIdentity.memberId).toBe("22222222-2222-4222-8222-000000000003");

    const leaderIdentity = resolveActiveMemberIdentity({
      role: "president",
      authToken: null,
    });
    expect(leaderIdentity.canonicalRole).toBe("leader");
    expect(leaderIdentity.memberId).toBe("22222222-2222-4222-8222-000000000001");
    expect(leaderIdentity.memberId).not.toBe(checkerIdentity.memberId);

    setAuthToken(null);
  });

  it("rejects invalid paidAmount currency values in mock confirmBuyerPayment", async () => {
    const targetId = MOCK_ORDERS[0].id;
    for (const badAmount of ["0", "-250", "not-a-number"]) {
      await expect(
        apiClient.confirmBuyerPayment(targetId, {
          paymentRef: "UTR-BAD",
          paidAmount: badAmount,
        })
      ).rejects.toBeInstanceOf(ApiError);
    }
  });
});
