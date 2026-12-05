import { describe, expect, it } from "vitest";
import { APPROVALS_COPY } from "../approvals-quorum";
import {
  COSTING_ALLOCATION_COPY,
  COSTING_EXTRA_COPY,
} from "../costing-allocation-i18n";
import { SEEDED_SHG_MEMBERS } from "../engines";
import { EVIDENCE_COPY } from "../evidence-scorecard";
import { formatInrAmount } from "../format";
import { analyzeMultiOrderCapacity } from "../material-capacity";
import {
  localizeChecklistItemLabel,
  QUALITY_COPY,
} from "../quality-inspection";
import { WORK_LOG_COPY } from "../work-log-voice";

describe("Section 4 UX, jargon removal & remaining i18n fixes", () => {
  it("removes internal screen numbers and developer jargon across en/mr/hi copy", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const workLog = WORK_LOG_COPY[locale];
      expect(workLog.eyebrow).not.toMatch(/Screen \d|स्क्रीन/i);
      expect(workLog.fieldTask).not.toBe("task_name");
      expect(workLog.fieldQuantity).not.toBe("quantity_done");
      expect(workLog.fieldClarification).not.toBe("needs_clarification");

      const approvals = APPROVALS_COPY[locale];
      expect(approvals.eyebrow).not.toMatch(/Screen \d|स्क्रीन/i);
      expect(approvals.rules[2].subtitle).not.toContain("expires_at");
      expect(approvals.offlineQueuedNotice).not.toContain("Idempotency-Key");

      const quality = QUALITY_COPY[locale];
      expect(quality.eyebrow).not.toMatch(/Screen \d|स्क्रीन/i);
      expect(quality.savedOfflineMsg).not.toContain("Idempotency-Key");

      const evidence = EVIDENCE_COPY[locale];
      expect(evidence.eyebrow).not.toMatch(/Screen \d|स्क्रीन/i);
      expect(evidence.scorecardSubtitle).not.toContain("backend/evals/report.json");

      const costing = COSTING_ALLOCATION_COPY[locale];
      expect(costing.costing.wageFloorTitle).not.toContain("(N7)");
      expect(COSTING_EXTRA_COPY[locale].summarySubtitle).not.toContain("LLM");
    }
  });

  it("formats INR once without double rupee symbol", () => {
    const formatted = formatInrAmount("15750.00");
    expect(formatted).toBe("₹15,750.00");
    expect(formatted.startsWith("₹₹")).toBe(false);
  });

  it("translates seeded quality checklist labels and capacity suggestions in mr and hi", () => {
    expect(
      localizeChecklistItemLabel("Airtight jar seal and zero oil leakage", "mr")
    ).toContain("हवाबंद");
    expect(
      localizeChecklistItemLabel("Airtight jar seal and zero oil leakage", "hi")
    ).toContain("एयरटाइट");

    const mrSummary = analyzeMultiOrderCapacity({
      members: SEEDED_SHG_MEMBERS,
      draftAssignments: [{ memberId: "m-01", assignedQty: 20 }],
      targetDueDate: "2026-12-10",
      requiredSkill: "stitching",
      locale: "mr",
    });
    const conflict = mrSummary.memberRows.find((r) => r.status === "conflict");
    expect(conflict?.suggestion).toContain("ऑर्डर्ससह");
  });
});
