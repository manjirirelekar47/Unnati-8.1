import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveStaticTranslation } from "../dynamic-translate";
import { canRoleAccessPath } from "../role-access";
import {
  buildQualityVerdictReadback,
  buildTwoStepQualityMemberReadAloud,
  clearPilotCheckStore,
  evaluateQualityGate,
  getOrderDefectNotesPlaceholder,
  getPilotCheckRecord,
  QUALITY_COPY,
  QUALITY_PILOT_STORAGE_KEY,
  reconcileBatchQuantities,
  resolveMemberTwoStepStatus,
  savePilotCheckRecord,
} from "../quality-inspection";
import type { QualityCheck } from "../../types/api";

describe("Quality Inspection Checklist & Gate Helpers", () => {
  const sampleChecks: QualityCheck[] = [
    { id: "c1", label: "Seal intact", required: true, passed: true },
    { id: "c2", label: "Weight verified", required: true, passed: false },
    { id: "c3", label: "Extra tag", required: false, passed: false },
  ];

  it("reconciles batch quantities and catches over-allocation", () => {
    const valid = reconcileBatchQuantities({
      batchQuantity: 100,
      accepted: 90,
      rework: 6,
      rejected: 4,
    });
    expect(valid.inspected).toBe(100);
    expect(valid.isFullyReconciled).toBe(true);
    expect(valid.isOverAllocated).toBe(false);
    expect(valid.reworkRatePct).toBe(6);

    const over = reconcileBatchQuantities({
      batchQuantity: 100,
      accepted: 95,
      rework: 10,
      rejected: 0,
    });
    expect(over.isOverAllocated).toBe(true);
    expect(over.isValid).toBe(false);
  });

  it("blocks dispatch and payout stage 2 until required checks pass with zero rework/rejects", () => {
    const blocked = evaluateQualityGate({
      batchQuantity: 100,
      accepted: 94,
      rework: 6,
      rejected: 0,
      checklist: sampleChecks,
      locale: "en",
    });
    expect(blocked.dispatchReady).toBe(false);
    expect(blocked.payoutStageUnlocked).toBe(false);
    expect(blocked.gateStatus).toBe("blocked");
    expect(blocked.blockReasons.length).toBeGreaterThanOrEqual(2);

    const passed = evaluateQualityGate({
      batchQuantity: 100,
      accepted: 100,
      rework: 0,
      rejected: 0,
      checklist: sampleChecks.map((c) => (c.required ? { ...c, passed: true } : c)),
      locale: "en",
    });
    expect(passed.dispatchReady).toBe(true);
    expect(passed.payoutStageUnlocked).toBe(true);
    expect(passed.gateStatus).toBe("passed");
    expect(passed.blockReasons).toEqual([]);
  });

  it("builds localized TTS verdict sentences and UI copy across en/mr/hi", () => {
    const passed = evaluateQualityGate({
      batchQuantity: 100,
      accepted: 100,
      rework: 0,
      rejected: 0,
      checklist: [{ id: "c1", label: "Seal intact", required: true, passed: true }],
    });

    for (const locale of ["en", "mr", "hi", "kn"] as const) {
      const sentence = buildQualityVerdictReadback({
        orderTitle: "Mango Pickle Jars",
        unitLabel: "jars",
        evaluation: passed,
        locale,
      });
      expect(sentence).toContain("100");
      expect(QUALITY_COPY[locale].listenButton.length).toBeGreaterThan(0);

      const totePlaceholder = getOrderDefectNotesPlaceholder(
        { code: "ORD-2026-101", title: "Handloom Cotton Tote Sets", categoryLabel: "Garments" },
        locale
      );
      const picklePlaceholder = getOrderDefectNotesPlaceholder(
        { code: "ORD-2026-102", title: "Mango Pickle Jars & Spice Blends", categoryLabel: "Food products" },
        locale
      );
      const planterPlaceholder = getOrderDefectNotesPlaceholder(
        { code: "ORD-2026-103", title: "Hand-Painted Terracotta Planters", categoryLabel: "Handmade crafts" },
        locale
      );
      expect(totePlaceholder).not.toBe(picklePlaceholder);
      expect(picklePlaceholder).not.toBe(planterPlaceholder);
      expect(totePlaceholder.length).toBeGreaterThan(10);
    }
  });

  it("translates seeded quality task names, rework notes, and verdict inputs across mr/hi/kn", () => {
    const qualityPageSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/quality/page.tsx"),
      "utf-8"
    );
    expect(qualityPageSource).toContain("{tx(member.task_name)}");
    expect(qualityPageSource).toContain("localizeUnitLabel(memberQuality.unit, locale)");

    const inspectPageSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/quality/inspect/[memberId]/page.tsx"),
      "utf-8"
    );
    expect(inspectPageSource).toContain("{tx(activeMember.task_name)}");

    const offlineBannerSource = fs.readFileSync(
      path.resolve(__dirname, "../../components/offline/OfflineQueueBanner.tsx"),
      "utf-8"
    );
    expect(offlineBannerSource).toContain("ನಕಲು ಇಲ್ಲದೆ ಸಿಂಕ್ ಆಗಿವೆ");

    const seededTasks = [
      "Cut & panel preparation",
      "Assembly & finishing",
      "Labeling & bundle packing",
      "Jar filling and lid sealing completed",
      "Stitching & Tailoring",
      "Pending rework re-inspection",
    ];
    for (const loc of ["mr", "hi", "kn"] as const) {
      for (const item of seededTasks) {
        const translated = resolveStaticTranslation(item, loc);
        expect(translated && translated !== item).toBe(true);
      }
    }
  });
});

describe("Two-Step Quality Inspection Workflow (4 Languages + Offline Fallback)", () => {
  afterEach(() => {
    clearPilotCheckStore();
    vi.unstubAllGlobals();
  });

  it("allows checker on /quality/inspect/[memberId] and blocks leader and member", () => {
    expect(canRoleAccessPath("checker", "/quality/inspect/mem-01")).toBe(true);
    expect(canRoleAccessPath("quality_checker", "/quality/inspect/mem-01")).toBe(
      true
    );
    expect(canRoleAccessPath("leader", "/quality/inspect/mem-01")).toBe(false);
    expect(canRoleAccessPath("member", "/quality/inspect/mem-01")).toBe(false);
  });

  it("computes the 4 member inspection status badges accurately and persists pilot checks", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });

    expect(
      resolveMemberTwoStepStatus({
        assignedQty: 35,
        gradeAQty: 0,
        reworkQty: 0,
        rejectedQty: 0,
        pilotVerdict: null,
      })
    ).toBe("pending_pilot");

    savePilotCheckRecord({
      orderId: "ord-101",
      memberId: "mem-1",
      verdict: "grade_a",
      sampleSize: 5,
      checklistResults: [
        { id: "c1", label: "Check seam", required: true, passed: true },
      ],
      notes: "",
      inspectorName: "Asha",
    });
    expect(store.has(QUALITY_PILOT_STORAGE_KEY)).toBe(true);
    expect(getPilotCheckRecord("ord-101", "mem-1")?.verdict).toBe("grade_a");

    expect(
      resolveMemberTwoStepStatus({
        assignedQty: 35,
        gradeAQty: 5,
        reworkQty: 0,
        rejectedQty: 0,
        pilotVerdict: "grade_a",
      })
    ).toBe("pilot_approved_pending_final");

    expect(
      resolveMemberTwoStepStatus({
        assignedQty: 35,
        gradeAQty: 30,
        reworkQty: 5,
        rejectedQty: 0,
        pilotVerdict: "grade_b",
      })
    ).toBe("rework_needed");

    expect(
      resolveMemberTwoStepStatus({
        assignedQty: 35,
        gradeAQty: 35,
        reworkQty: 0,
        rejectedQty: 0,
        pilotVerdict: "grade_a",
        checklistResults: [
          { id: "c1", label: "Check seam", required: true, passed: true },
        ],
      })
    ).toBe("inspection_complete");
  });

  it("provides 4-language qualityWorkflow copy, TTS two-step readback, offline fallback, and uniform Step 1 / Step 2 blocks", () => {
    for (const locale of ["en", "mr", "hi", "kn"] as const) {
      const sentence = buildTwoStepQualityMemberReadAloud({
        memberName: "Sunita",
        taskName: "Stitching",
        assignedQty: 35,
        pilotVerdict: "grade_a",
        gradeAQty: 33,
        reworkQty: 2,
        rejectedQty: 0,
        unitLabel: "pieces",
        notes: "Reinforce 2 handles",
        locale,
      });
      expect(sentence).toContain("Sunita");
      expect(sentence).toContain("35");
      expect(sentence).toContain("Reinforce 2 handles");
    }

    const i18nSrc = fs.readFileSync(path.resolve(__dirname, "../i18n.ts"), "utf-8");
    const wfMatches = i18nSrc.match(/qualityWorkflow:/g) ?? [];
    expect(wfMatches).toHaveLength(4);
    expect(i18nSrc).toContain("Pending Pilot Check");
    expect(i18nSrc).toContain("Pilot Approved — Pending Final Check");
    expect(i18nSrc).toContain("Inspection Complete");
    expect(i18nSrc).toContain("Rework Needed");
    expect(i18nSrc).toContain("ಪೈಲಟ್ ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ");

    const landingSrc = fs.readFileSync(
      path.resolve(__dirname, "../../app/quality/page.tsx"),
      "utf-8"
    );
    expect(landingSrc).toContain("getAllMockOrdersHydrated");
    expect(landingSrc).toContain("getMockOrderMemberQuality");
    expect(landingSrc).toContain("isOfflineOrTransientError");
    expect(landingSrc).toContain('data-testid="quality-active-work-header"');
    expect(landingSrc).toContain('data-testid="required-quality-checks-banner"');
    expect(landingSrc).toContain('data-testid="contributing-members-list"');
    expect(landingSrc).toContain('data-testid="total-batch-summary-block"');

    const inspectSrc = fs.readFileSync(
      path.resolve(__dirname, "../../app/quality/inspect/[memberId]/page.tsx"),
      "utf-8"
    );
    expect(inspectSrc).toContain('data-testid="back-to-members-btn"');
    expect(inspectSrc).toContain('data-testid="section-a-pilot-panel"');
    expect(inspectSrc).toContain('data-testid="section-b-final-panel"');
    expect(inspectSrc).toContain("data-testid={`pilot-option-${verdict}`}");
    expect(inspectSrc).toContain("data-testid={`final-option-${option}`}");
    expect(inspectSrc).toContain('data-testid="submit-quality-btn"');
  });
});
