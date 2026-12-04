import { describe, expect, it } from "vitest";
import {
  buildEvidenceReadbackSentence,
  computeCompressionStats,
  EVIDENCE_COPY,
  scaleDimensions,
  VOICE_EVAL_REPORT_SNAPSHOT,
} from "../evidence-scorecard";

describe("Evidence Uploader & Evaluation Scorecard Helpers", () => {
  it("computes client-side image scaling and bandwidth savings", () => {
    const scaled = scaleDimensions(4000, 3000, 1024);
    expect(scaled).toEqual({ width: 1024, height: 768 });

    const small = scaleDimensions(800, 600, 1024);
    expect(small).toEqual({ width: 800, height: 600 });

    const stats = computeCompressionStats(1_450_000, 82_000);
    expect(stats.originalKb).toBe(1416);
    expect(stats.compressedKb).toBe(80);
    expect(stats.savingsPercent).toBe(94);
  });

  it("matches the 30-phrase evaluation report and 47 backend unit tests", () => {
    expect(VOICE_EVAL_REPORT_SNAPSHOT.summary.total).toBe(30);
    expect(VOICE_EVAL_REPORT_SNAPSHOT.summary.exact_match_accuracy).toBe(1.0);
    expect(VOICE_EVAL_REPORT_SNAPSHOT.by_language.mr.total).toBe(10);
    expect(VOICE_EVAL_REPORT_SNAPSHOT.by_language.hi.total).toBe(10);
    expect(VOICE_EVAL_REPORT_SNAPSHOT.by_language.en.total).toBe(10);
    expect(VOICE_EVAL_REPORT_SNAPSHOT.backend_unit_tests_passed).toBe(47);
  });

  it("builds localized TTS read-back sentences and copy across en/mr/hi", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const sentence = buildEvidenceReadbackSentence({
        orderTitle: "Cotton Tote Sets",
        acceptedQty: 100,
        orderedQty: 100,
        proofCount: 3,
        report: VOICE_EVAL_REPORT_SNAPSHOT,
        locale,
      });
      expect(sentence).toContain("100");
      expect(EVIDENCE_COPY[locale].listenButton.length).toBeGreaterThan(0);
    }
  });
});
