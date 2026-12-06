import { describe, expect, it } from "vitest";
import {
  buildEvidenceReadbackSentence,
  computeCompressionStats,
  EVIDENCE_COPY,
  resolveProofUploaderRole,
  scaleDimensions,
} from "../evidence-scorecard";

describe("Product Quality Proofs Helpers", () => {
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

  it("builds localized TTS read-back sentences and copy across en/mr/hi without voice eval metrics", () => {
    for (const locale of ["en", "mr", "hi"] as const) {
      const sentence = buildEvidenceReadbackSentence({
        orderTitle: "Cotton Tote Sets",
        acceptedQty: 100,
        orderedQty: 100,
        proofCount: 3,
        locale,
      });
      expect(sentence).toContain("100");
      expect(sentence).not.toContain("voice benchmark");
      expect(EVIDENCE_COPY[locale].listenButton.length).toBeGreaterThan(0);
      expect(EVIDENCE_COPY[locale].title).not.toContain("Scorecard");
      expect(EVIDENCE_COPY[locale].uploaderTitle.length).toBeGreaterThan(0);
      expect(EVIDENCE_COPY[locale].uploaderSubtitle.length).toBeGreaterThan(0);
      expect(EVIDENCE_COPY[locale].sharedVisibilityLabel.length).toBeGreaterThan(0);
    }
    expect(EVIDENCE_COPY.en.uploaderTitle).toBe("Upload Batch or Dispatch Photo");
    expect(resolveProofUploaderRole("batch_completion")).toBe("quality_checker");
    expect(resolveProofUploaderRole("dispatch_receipt")).toBe("leader");
    expect(resolveProofUploaderRole("batch_completion", "leader")).toBe("leader");
  });
});
