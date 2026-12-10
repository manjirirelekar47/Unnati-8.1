"use client";

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "SVG",
  "PATH",
  "NAV",
  "HEADER",
  "FOOTER",
  "SELECT",
  "OPTION",
  "TEMPLATE",
]);

function isNodeHidden(el: Element): boolean {
  if (el.getAttribute("aria-hidden") === "true") return true;
  if (el.getAttribute("data-read-aloud-skip") === "true") return true;
  if (el.hasAttribute("hidden")) return true;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return true;
      }
    } catch {
      // Ignore computed style issues on detached elements
    }
  }
  return false;
}

/**
 * Extract clean, deduplicated readable text from visible headings, cards, badges, and paragraphs
 * inside `<main>` (skipping navbars, hidden inputs, and icons) as a universal live DOM fallback.
 */
export function extractVisibleMainText(
  root?: ParentNode | null,
  maxChars = 1100
): string {
  if (typeof document === "undefined" && !root) return "";
  const target =
    root ??
    (typeof document !== "undefined"
      ? document.querySelector("main") ?? document.body
      : null);
  if (!target) return "";

  const segments: string[] = [];
  const seen = new Set<string>();

  const pushSegment = (raw: string) => {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 2) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    segments.push(clean);
  };

  const walk = (node: Node) => {
    if (node.nodeType === 1) {
      const el = node as Element;
      const tag = el.tagName.toUpperCase();
      if (SKIP_TAGS.has(tag) || isNodeHidden(el)) return;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") {
        // Skip form inputs and repetitive icon-button chrome in page summary fallback
        return;
      }
      if (
        tag === "H1" ||
        tag === "H2" ||
        tag === "H3" ||
        tag === "H4" ||
        tag === "P" ||
        tag === "LI" ||
        tag === "DT" ||
        tag === "DD"
      ) {
        pushSegment(el.textContent ?? "");
        return;
      }
    }

    const children = node.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      walk(children[i]);
    }
  };

  walk(target);

  if (segments.length === 0) {
    const rawFallback = (target.textContent ?? "").replace(/\s+/g, " ").trim();
    return rawFallback.slice(0, maxChars);
  }

  const joined = segments.join(". ").replace(/\.\s*\./g, ".").trim();
  if (joined.length <= maxChars) return joined;

  const sliced = joined.slice(0, maxChars);
  const lastPeriod = Math.max(
    sliced.lastIndexOf("."),
    sliced.lastIndexOf("।"),
    sliced.lastIndexOf(" ")
  );
  return (lastPeriod > maxChars / 2 ? sliced.slice(0, lastPeriod) : sliced).trim();
}
