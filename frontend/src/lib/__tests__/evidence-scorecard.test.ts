import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildEvidenceReadbackSentence,
  compressImageOnCanvas,
  computeCompressionStats,
  DEFAULT_MAX_IMAGE_DIMENSION,
  EVIDENCE_COPY,
  formatBandwidthSaved,
  IMAGE_COMPRESSION_THRESHOLD_BYTES,
  resolveProofUploaderRole,
  scaleDimensions,
} from "../evidence-scorecard";

function createMockImageFile(sizeBytes: number, name = "proof.jpg", type = "image/jpeg"): File {
  const bytes = new Uint8Array(sizeBytes).fill(65);
  return new File([bytes], name, { type });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Product Quality Proofs Helpers", () => {
  it("computes client-side image scaling and bandwidth savings without negative or -0% values", () => {
    const scaled = scaleDimensions(4000, 3000, 1024);
    expect(scaled).toEqual({ width: 1024, height: 768 });

    const scaledDefault = scaleDimensions(2560, 1920);
    expect(scaledDefault).toEqual({
      width: DEFAULT_MAX_IMAGE_DIMENSION,
      height: 960,
    });

    const small = scaleDimensions(800, 600, 1024);
    expect(small).toEqual({ width: 800, height: 600 });

    const stats = computeCompressionStats(1_450_000, 82_000);
    expect(stats.originalKb).toBe(1416);
    expect(stats.compressedKb).toBe(80);
    expect(stats.savingsPercent).toBe(94);
    expect(formatBandwidthSaved(stats.savingsPercent)).toBe("-94%");

    const zeroOrInflated = computeCompressionStats(78_000, 95_000);
    expect(zeroOrInflated.savingsPercent).toBe(0);
    expect(formatBandwidthSaved(zeroOrInflated.savingsPercent)).toBe("0%");
    expect(formatBandwidthSaved(-0)).toBe("0%");
    expect(formatBandwidthSaved(-12)).toBe("0%");
  });

  it("bypasses <canvas> compression completely for files <= 100 KB and reports 0% saved", async () => {
    const createElementSpy = vi.fn();
    vi.stubGlobal("document", { createElement: createElementSpy });

    for (const sizeBytes of [78 * 1024, IMAGE_COMPRESSION_THRESHOLD_BYTES]) {
      const smallFile = createMockImageFile(sizeBytes, "small-proof.png", "image/png");
      const result = await compressImageOnCanvas(smallFile);

      expect(createElementSpy).not.toHaveBeenCalled();
      expect(result.originalBytes).toBe(sizeBytes);
      expect(result.compressedBytes).toBe(sizeBytes);
      expect(result.compressedKb).toBe(result.originalKb);
      expect(result.savingsPercent).toBe(0);
      expect(formatBandwidthSaved(result.savingsPercent)).toBe("0%");
      expect(result.keptOriginal).toBe(true);
      expect(result.keptOriginalReason).toBe("below_threshold");
      expect(result.mimeType).toBe("image/png");
      expect(result.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    }
  });

  it("downscales > 100 KB files to max 1280px and falls back to original if canvas output is not smaller", async () => {
    const originalSize = 150 * 1024;
    const largeFile = createMockImageFile(originalSize, "photo.jpg", "image/jpeg");

    const drawImageSpy = vi.fn();
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: drawImageSpy }),
      toBlob: (cb: (blob: Blob | null) => void) => {
        // Simulate an already-compressed JPEG inflating to 190 KB under re-encoding
        cb(new Blob([new Uint8Array(190 * 1024)], { type: "image/jpeg" }));
      },
      toDataURL: () => "",
    };

    const createElementSpy = vi.fn(() => mockCanvas);
    vi.stubGlobal("document", { createElement: createElementSpy });
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-url"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal(
      "Image",
      class MockImage {
        naturalWidth = 2560;
        naturalHeight = 1920;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          this.onload?.();
        }
      }
    );

    const fallbackResult = await compressImageOnCanvas(largeFile);
    expect(createElementSpy).toHaveBeenCalledWith("canvas");
    expect(mockCanvas.width).toBe(1280);
    expect(mockCanvas.height).toBe(960);
    expect(drawImageSpy).toHaveBeenCalledTimes(1);
    expect(fallbackResult.compressedBytes).toBe(originalSize);
    expect(fallbackResult.savingsPercent).toBe(0);
    expect(formatBandwidthSaved(fallbackResult.savingsPercent)).toBe("0%");
    expect(fallbackResult.keptOriginal).toBe(true);
    expect(fallbackResult.keptOriginalReason).toBe("no_reduction");

    // When canvas output IS smaller, return compressed blob and positive savings
    mockCanvas.toBlob = (cb: (blob: Blob | null) => void) => {
      cb(new Blob([new Uint8Array(60 * 1024)], { type: "image/jpeg" }));
    };
    const compressedResult = await compressImageOnCanvas(largeFile);
    expect(compressedResult.compressedBytes).toBe(60 * 1024);
    expect(compressedResult.savingsPercent).toBe(60);
    expect(formatBandwidthSaved(compressedResult.savingsPercent)).toBe("-60%");
    expect(compressedResult.keptOriginal).toBe(false);
  });

  it("ensures all 3 top summary cards on /quality and /evidence use identical default neutral styling without active highlight", () => {
    const qualitySource = fs.readFileSync(
      path.resolve(__dirname, "../../app/quality/page.tsx"),
      "utf-8"
    );
    const evidenceSource = fs.readFileSync(
      path.resolve(__dirname, "../../app/evidence/page.tsx"),
      "utf-8"
    );
    const editorialCardSource = fs.readFileSync(
      path.resolve(__dirname, "../../components/design-system/EditorialCard.tsx"),
      "utf-8"
    );

    const qualityCards = qualitySource.match(/<EditorialCard[\s\S]*?\/>/g) ?? [];
    const evidenceCards = evidenceSource.match(/<EditorialCard[\s\S]*?\/>/g) ?? [];

    expect(qualityCards).toHaveLength(3);
    expect(evidenceCards).toHaveLength(3);

    for (const cardTag of [...qualityCards, ...evidenceCards]) {
      expect(cardTag).not.toMatch(/\bactive\b/);
    }

    expect(editorialCardSource).toContain("active = false");
    expect(editorialCardSource).toContain(
      "border-border-warm bg-surface-ivory text-ink-plum hover:border-accent-terracotta hover:bg-accent-terracotta hover:text-white"
    );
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
      expect(EVIDENCE_COPY[locale].keptOriginalThresholdNote.length).toBeGreaterThan(0);
    }
    expect(EVIDENCE_COPY.en.uploaderTitle).toBe("Upload Batch or Dispatch Photo");
    expect(EVIDENCE_COPY.en.keptOriginalThresholdNote).toBe(
      "Kept original (already < 100 KB)"
    );
    expect(resolveProofUploaderRole("batch_completion")).toBe("quality_checker");
    expect(resolveProofUploaderRole("dispatch_receipt")).toBe("leader");
    expect(resolveProofUploaderRole("batch_completion", "leader")).toBe("leader");
  });
});
