import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiClient,
  getAuthToken,
  isBackendWarm,
  isMockModeEnabled,
  isValidIndianMobile10,
  isValidOptionalIndianMobile,
  normalizeIndianMobile,
  resetBackendWarmUpState,
  setAuthToken,
  setClientDemoSessionMode,
  warmUpBackend,
} from "../api";
import { getLoginPageCopy } from "../role-access";

describe("Mobile SMS OTP Login Flow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    setClientDemoSessionMode(false);
    setAuthToken(null);
    resetBackendWarmUpState();
    vi.useRealTimers();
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

  it("normalizes +91, 91, leading 0, spaces, hyphens, and parentheses and validates [6-9]\\d{9}", () => {
    expect(normalizeIndianMobile("+919699608573")).toBe("9699608573");
    expect(normalizeIndianMobile("+91 96996 08573")).toBe("9699608573");
    expect(normalizeIndianMobile("(969) 960-8573")).toBe("9699608573");
    expect(normalizeIndianMobile("09699608573")).toBe("9699608573");
    expect(normalizeIndianMobile("9699608573")).toBe("9699608573");

    expect(isValidIndianMobile10("+91 96996 08573")).toBe(true);
    expect(isValidIndianMobile10("09699608573")).toBe(true);
    expect(isValidIndianMobile10("5123456789")).toBe(false);
    expect(isValidIndianMobile10("12345")).toBe(false);
    expect(isValidOptionalIndianMobile("")).toBe(true);
    expect(isValidOptionalIndianMobile("   ")).toBe(true);
    expect(isValidOptionalIndianMobile("+91 96996-08573")).toBe(true);
    expect(isValidOptionalIndianMobile("5123456789")).toBe(false);
    expect(isValidOptionalIndianMobile("asha@example.com")).toBe(false);
  });

  it("supports blank 1-click demo login and surfaces backend-offline message for live OTP on localhost", async () => {
    const localMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => localMap.get(k) ?? null,
        setItem: (k: string, v: string) => localMap.set(k, v),
        removeItem: (k: string) => localMap.delete(k),
      },
      sessionStorage: {
        getItem: (k: string) => sessionMap.get(k) ?? null,
        setItem: (k: string, v: string) => sessionMap.set(k, v),
        removeItem: (k: string) => sessionMap.delete(k),
      },
    });
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost:8000");

    // 1. Offline backend on OTP send -> clear backend-unreachable message (status 0), not invalid-mobile error
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(
      apiClient.sendLoginOtp({ mobileNumber: "+91 96996 08573", role: "leader" })
    ).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/localhost:8000/i),
    });

    // 2. Blank 1-click demo login succeeds even when backend returns 403 (MOCK_MODE=false) or is offline
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({
          detail: "Passwordless demo session login is disabled when MOCK_MODE=false",
        }),
      })
    );
    const demoSession = await apiClient.createAuthSession({ role: "leader" });
    expect(demoSession.role).toBe("leader");
    expect(isMockModeEnabled()).toBe(true);
  });

  it("deduplicates cold-start warm-up pings, retries 503 during boot, and retries transient OTP failures on remote backends", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PUBLIC_MOCK_MODE", "false");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://unnati-backend.onrender.com");

    let wakingSignals = 0;
    let healthCalls = 0;
    let otpCalls = 0;

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/health")) {
        healthCalls += 1;
        if (healthCalls === 1) {
          return new Response("Booting", { status: 503 });
        }
        return new Response(
          JSON.stringify({ status: "ok", mockMode: false, timestamp: "2026-12-15T09:00:00Z" }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/api/auth/otp/send")) {
        otpCalls += 1;
        if (otpCalls === 1) {
          return new Response("Bad Gateway", { status: 502 });
        }
        return new Response(
          JSON.stringify({
            challengeId: "chg-warm-1",
            maskedMobile: "+91******1223",
            provider: "twilio",
            expiresInSeconds: 300,
            cooldownSeconds: 30,
            devOtp: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    // Concurrent warmUpBackend calls share one single-flight /api/health sequence and retry 503 -> 200
    const p1 = warmUpBackend({
      onWaking: () => {
        wakingSignals += 1;
      },
    });
    const p2 = warmUpBackend();

    await vi.advanceTimersByTimeAsync(2000);
    const [h1, h2] = await Promise.all([p1, p2]);
    expect(h1?.status).toBe("ok");
    expect(h2?.status).toBe("ok");
    expect(healthCalls).toBe(2);
    expect(wakingSignals).toBeGreaterThanOrEqual(1);
    expect(isBackendWarm()).toBe(true);

    // Subsequent remote OTP request retries once cleanly on transient 502
    const otpPromise = apiClient.sendLoginOtp({
      mobileNumber: "9823011223",
      role: "leader",
    });
    await vi.advanceTimersByTimeAsync(2000);
    const sent = await otpPromise;
    expect(otpCalls).toBe(2);
    expect(sent.challengeId).toBe("chg-warm-1");
  });
});
