import { describe, expect, it, vi } from "vitest";
import { apiClient, ApiError, getAuthToken, setAuthToken } from "../api";
import type { Locale } from "../i18n";
import {
  getInviteOnboardingCopy,
  getRoleSampleInviteCode,
  resolveSubModeForRoleSwitch,
  validateInviteCodeForRole,
} from "../invite-onboarding-i18n";
import {
  buildInviteShareSmsText,
  buildInviteShareWhatsAppText,
} from "../sms-share";

const LOCALES: Locale[] = ["en", "mr", "hi"];
const HAS_DEVANAGARI = /[\u0900-\u097F]/;

describe("Invite-code onboarding copy and share helpers", () => {
  it("provides localized invite copy across en, mr, and hi", () => {
    for (const locale of LOCALES) {
      const copy = getInviteOnboardingCopy(locale);
      expect(copy.roleSubModes.openWorkspace.length).toBeGreaterThan(3);
      expect(copy.roleSubModes.createNewShg.length).toBeGreaterThan(3);
      expect(copy.roleSubModes.directLogin.length).toBeGreaterThan(3);
      expect(copy.roleSubModes.joinWithInvite.length).toBeGreaterThan(3);
      expect(copy.createShgForm.submitCta.length).toBeGreaterThan(3);
      expect(copy.inviteForm.submitCta.length).toBeGreaterThan(3);
      expect(copy.leaderCard.qcCodeLabel.length).toBeGreaterThan(3);
      expect(copy.leaderCard.memCodeLabel.length).toBeGreaterThan(3);
      expect(copy.leaderCard.generateNewCodesBtn.length).toBeGreaterThan(3);
      if (locale !== "en") {
        expect(HAS_DEVANAGARI.test(copy.roleSubModes.openWorkspace)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.roleSubModes.createNewShg)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.roleSubModes.directLogin)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.roleSubModes.joinWithInvite)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.createShgForm.submitCta)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.leaderCard.title)).toBe(true);
        expect(HAS_DEVANAGARI.test(copy.leaderCard.generateNewCodesBtn)).toBe(true);
      }
    }
  });

  it("maps role-matched sample invite codes and resets invalid sub-modes on role switch", () => {
    expect(getRoleSampleInviteCode("member")).toBe("UNNATI-MEM-482");
    expect(getRoleSampleInviteCode("quality_checker")).toBe("UNNATI-QC-482");
    expect(getRoleSampleInviteCode("checker")).toBe("UNNATI-QC-482");

    expect(resolveSubModeForRoleSwitch("leader", "member", "create_shg")).toBe("direct");
    expect(resolveSubModeForRoleSwitch("member", "leader", "invite")).toBe("direct");
    expect(resolveSubModeForRoleSwitch("member", "checker", "invite")).toBe("invite");
    expect(resolveSubModeForRoleSwitch("leader", "leader", "create_shg")).toBe(
      "create_shg"
    );

    for (const locale of LOCALES) {
      expect(validateInviteCodeForRole("member", "UNNATI-QC-482", locale)).toBeTruthy();
      expect(validateInviteCodeForRole("checker", "UNNATI-MEM-482", locale)).toBeTruthy();
      expect(validateInviteCodeForRole("member", "UNNATI-MEM-482", locale)).toBeNull();
      expect(validateInviteCodeForRole("checker", "UNNATI-QC-482", locale)).toBeNull();
    }
  });

  it("formats plain-text SMS and bold WhatsApp invites across locales", () => {
    for (const locale of LOCALES) {
      const sms = buildInviteShareSmsText(
        {
          role: "quality_checker",
          inviteCode: "UNNATI-QC-482",
          groupName: "Savitribai SHG",
          loginUrl: "https://unnati.demo/login",
        },
        locale
      );
      expect(sms).toContain("UNNATI-QC-482");
      expect(sms).toContain("Savitribai SHG");
      expect(sms).toContain("https://unnati.demo/login");
      expect(sms).not.toContain("**");
      expect(sms).not.toMatch(/^#\s/m);

      const wa = buildInviteShareWhatsAppText(
        {
          role: "member",
          inviteCode: "UNNATI-MEM-482",
          groupName: "Savitribai SHG",
        },
        locale
      );
      expect(wa).toContain("UNNATI-MEM-482");
      expect(wa).toContain("*");
    }
  });

  it("validates invite join and keypad member registration in mock mode", async () => {
    const prevMock = process.env.NEXT_PUBLIC_MOCK_MODE;
    process.env.NEXT_PUBLIC_MOCK_MODE = "true";
    try {
      const qcSession = await apiClient.joinWithInvite({
        invite_code: "  unnati-qc-482 ",
        member_name: "Sunita Patil",
        phone: "9823011223",
        preferred_language: "mr",
      });
      expect(qcSession.role).toBe("quality_checker");
      expect(qcSession.canonical_role).toBe("checker");
      expect(qcSession.preferred_language).toBe("mr");
      expect(qcSession.group_id).toBe("11111111-1111-4111-8111-000000000001");

      await expect(
        apiClient.joinWithInvite({
          invite_code: "BAD-CODE-999",
          member_name: "Test",
          phone: "9823011223",
          preferred_language: "en",
        })
      ).rejects.toThrow(/Invalid invite code/i);

      await expect(
        apiClient.addKeypadMember("11111111-1111-4111-8111-000000000001", {
          member_name: "Lata Tai",
          phone: "123",
          preferred_language: "mr",
        })
      ).rejects.toThrow(/10-digit Indian mobile/i);

      const keypad = await apiClient.addKeypadMember(
        "11111111-1111-4111-8111-000000000001",
        {
          member_name: "Lata Tai",
          phone: "9811122233",
          preferred_language: "hi",
        }
      );
      expect(keypad.memberName).toBe("Lata Tai");
      expect(keypad.phoneE164).toBe("+919811122233");

      const invites = await apiClient.getGroupInvites(
        "11111111-1111-4111-8111-000000000001"
      );
      expect(invites.inviteCodes.quality_checker).toBe("UNNATI-QC-482");
      expect(invites.inviteCodes.member).toBe("UNNATI-MEM-482");
    } finally {
      if (prevMock === undefined) {
        delete process.env.NEXT_PUBLIC_MOCK_MODE;
      } else {
        process.env.NEXT_PUBLIC_MOCK_MODE = prevMock;
      }
    }
  });

  it("creates a new SHG group, rotates invite codes, and rejects old rotated codes in mock mode", async () => {
    const prevMock = process.env.NEXT_PUBLIC_MOCK_MODE;
    process.env.NEXT_PUBLIC_MOCK_MODE = "true";
    try {
      await expect(
        apiClient.createShgGroup({
          group_name: "   ",
          leader_name: "Sunita",
          phone: "9823011223",
          preferred_language: "mr",
        })
      ).rejects.toThrow(/group name is required/i);

      await expect(
        apiClient.createShgGroup({
          group_name: "Tejaswini SHG",
          leader_name: "Sunita",
          phone: "1234",
          preferred_language: "mr",
        })
      ).rejects.toThrow(/10-digit Indian mobile/i);

      const created = await apiClient.createShgGroup({
        group_name: "Tejaswini Mahila Bachat Gat",
        leader_name: "Sunita Deshmukh",
        phone: "9823099887",
        preferred_language: "mr",
      });
      expect(created.group_name).toBe("Tejaswini Mahila Bachat Gat");
      expect(created.leader_name).toBe("Sunita Deshmukh");
      expect(created.role).toBe("leader");
      const oldQc = created.invites.quality_checker;
      const oldMem = created.invites.member;
      expect(oldQc).toMatch(/^UNNATI-QC-/);
      expect(oldMem).toMatch(/^UNNATI-MEM-/);

      const rotated = await apiClient.rotateGroupInvites(created.group_id);
      const newQc = rotated.inviteCodes.quality_checker;
      const newMem = rotated.inviteCodes.member;
      expect(newQc).toMatch(/^UNNATI-QC-/);
      expect(newMem).toMatch(/^UNNATI-MEM-/);
      expect(newQc).not.toBe(oldQc);
      expect(newMem).not.toBe(oldMem);

      await expect(
        apiClient.joinWithInvite({
          invite_code: oldQc,
          member_name: "Meena",
          phone: "9812345678",
          preferred_language: "mr",
        })
      ).rejects.toThrow(/Invalid invite code/i);

      const joinedNew = await apiClient.joinWithInvite({
        invite_code: newMem,
        member_name: "Pooja Pawar",
        phone: "9812345679",
        preferred_language: "mr",
      });
      expect(joinedNew.group_id).toBe(created.group_id);
      expect(joinedNew.role).toBe("member");
    } finally {
      if (prevMock === undefined) {
        delete process.env.NEXT_PUBLIC_MOCK_MODE;
      } else {
        process.env.NEXT_PUBLIC_MOCK_MODE = prevMock;
      }
    }
  });

  it("calls live backend fetch with bearer tokens and propagates 4xx errors when mock mode is false", async () => {
    const prevMock = process.env.NEXT_PUBLIC_MOCK_MODE;
    const prevFetch = globalThis.fetch;
    process.env.NEXT_PUBLIC_MOCK_MODE = "false";
    setAuthToken(null);

    const calls: Array<{ url: string; method: string; auth: string | null; body: string | null }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const url = typeof input === "string" ? input : input.toString();
      calls.push({
        url,
        method: init?.method || "GET",
        auth: headers.get("Authorization"),
        body: typeof init?.body === "string" ? init.body : null,
      });

      if (url.endsWith("/api/groups/create")) {
        return new Response(
          JSON.stringify({
            group_id: "g-live-1",
            group_name: "Live SHG",
            leader_id: "l-live-1",
            leader_name: "Sunita",
            role: "leader",
            preferred_language: "mr",
            phone: "9823011223",
            invites: { quality_checker: "UNNATI-QC-777", member: "UNNATI-MEM-777" },
            inviteCodes: { quality_checker: "UNNATI-QC-777", member: "UNNATI-MEM-777" },
            codes: [],
            accessToken: "jwt-live-leader-token",
            tokenType: "bearer",
            expiresIn: 86400,
            createdAt: "2026-12-09T10:00:00Z",
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/api/groups/g-live-1/invites")) {
        return new Response(
          JSON.stringify({
            groupId: "g-live-1",
            groupName: "Live SHG",
            inviteCodes: { quality_checker: "UNNATI-QC-777", member: "UNNATI-MEM-777" },
            codes: [],
            members: [],
            keypadMembers: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/api/groups/g-live-1/invites/rotate")) {
        return new Response(
          JSON.stringify({
            groupId: "g-live-1",
            groupName: "Live SHG",
            inviteCodes: { quality_checker: "UNNATI-QC-888", member: "UNNATI-MEM-888" },
            codes: [],
            members: [],
            keypadMembers: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/api/groups/g-live-1/keypad-members")) {
        return new Response(
          JSON.stringify({
            id: "kp-1",
            groupId: "g-live-1",
            memberName: "Lata Bai",
            phone: "9811122233",
            phoneE164: "+919811122233",
            preferredLanguage: "mr",
            createdAt: "2026-12-09T10:05:00Z",
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        );
      }

      if (url.endsWith("/api/auth/join-invite")) {
        return new Response(
          JSON.stringify({
            detail: "This invite code is for a Quality Checker.",
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        );
      }

      return new Response("Not found", { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const created = await apiClient.createShgGroup({
        group_name: "Live SHG",
        leader_name: "Sunita",
        phone: "9823011223",
        preferred_language: "mr",
      });
      expect(created.group_id).toBe("g-live-1");
      expect(getAuthToken()).toBe("jwt-live-leader-token");

      await apiClient.getGroupInvites("g-live-1");
      await apiClient.rotateGroupInvites("g-live-1");
      await apiClient.addKeypadMember("g-live-1", {
        member_name: "Lata Bai",
        phone: "9811122233",
        preferred_language: "mr",
      });

      expect(calls[1].auth).toBe("Bearer jwt-live-leader-token");
      expect(calls[2].auth).toBe("Bearer jwt-live-leader-token");
      expect(calls[3].auth).toBe("Bearer jwt-live-leader-token");

      await expect(
        apiClient.joinWithInvite({
          invite_code: "UNNATI-QC-777",
          member_name: "Kavita",
          phone: "9823011224",
          preferred_language: "mr",
          expected_role: "member",
        })
      ).rejects.toThrow(/Quality Checker/i);
      expect(calls[4].body).toContain('"expected_role":"member"');
      await expect(
        apiClient.joinWithInvite({
          invite_code: "UNNATI-QC-777",
          member_name: "Kavita",
          phone: "9823011224",
          preferred_language: "mr",
          expected_role: "member",
        })
      ).rejects.toBeInstanceOf(ApiError);
    } finally {
      setAuthToken(null);
      globalThis.fetch = prevFetch;
      if (prevMock === undefined) {
        delete process.env.NEXT_PUBLIC_MOCK_MODE;
      } else {
        process.env.NEXT_PUBLIC_MOCK_MODE = prevMock;
      }
    }
  });
});
