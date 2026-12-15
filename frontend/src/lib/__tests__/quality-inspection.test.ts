import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveStaticTranslation } from "../dynamic-translate";
import {
  buildQualityVerdictReadback,
  evaluateQualityGate,
  getOrderDefectNotesPlaceholder,
  QUALITY_COPY,
  reconcileBatchQuantities,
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
    expect(qualityPageSource).toContain("{tx(row.task_name)}");
    expect(qualityPageSource).toContain("{tx(activeMember.task_name)}");
    expect(qualityPageSource).toContain("localizeUnitLabel(memberQuality.unit, locale)");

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
