import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, getAuthToken, setAuthToken } from "../api";
import { getLoginPageCopy } from "../role-access";

describe("Mobile SMS OTP Login Flow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    setAuthToken(null);
  });

  it("sends and verifies OTP in mock mode and issues a session token", async () => {
    const sent = await apiClient.sendLoginOtp({
      mobileNumber: "+91 9823011223",
      role: "leader",
    });
    expect(sent.maskedMobile).toBe("+91******1223");
    expect(sent.devOtp).toBe("123456");

    await expect(
      apiClient.verifyLoginOtp({
        challengeId: sent.challengeId,
        mobileNumber: "9823011223",
        otp: "000000",
        role: "leader",
      })
    ).rejects.toBeInstanceOf(ApiError);

    const session = await apiClient.verifyLoginOtp({
      challengeId: sent.challengeId,
      mobileNumber: "9823011223",
      otp: "123456",
      role: "leader",
    });
    expect(session.role).toBe("leader");
    expect(session.accessToken.split(".")).toHaveLength(3);
  });

  it("calls live /api/auth/otp/send and /api/auth/otp/verify when MOCK_MODE=false", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({
          challengeId: "chg-123",
          maskedMobile: "+91******1223",
          provider: "fast2sms",
          expiresInSeconds: 300,
          cooldownSeconds: 30,
          devOtp: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({
          accessToken: "hdr.pay.sig",
          tokenType: "bearer",
          expiresIn: 86400,
          memberId: "22222222-2222-4222-8222-000000000001",
          groupId: "11111111-1111-4111-8111-000000000001",
          role: "leader",
          displayName: "Group Coordinator (Demo)",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const sent = await apiClient.sendLoginOtp({
      mobileNumber: "9823011223",
      role: "leader",
    });
    expect(sent.provider).toBe("fast2sms");
    expect(sent.devOtp).toBeNull();

    const session = await apiClient.verifyLoginOtp({
      challengeId: sent.challengeId,
      mobileNumber: "9823011223",
      otp: "654321",
    });
    expect(session.accessToken).toBe("hdr.pay.sig");
    expect(getAuthToken()).toBe("hdr.pay.sig");
  });

  it("provides localized live-mode OTP required hints across EN, MR, and HI", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const copy = getLoginPageCopy(locale);
      expect(copy.mobileRequiredHint.length).toBeGreaterThan(5);
      expect(copy.mobileRequiredLiveError.length).toBeGreaterThan(10);
    }
  });
});
