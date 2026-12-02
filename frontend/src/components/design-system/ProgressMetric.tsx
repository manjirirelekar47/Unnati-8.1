"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

type ProgressMetricProps = {
  label: string;
  percent: number;
  tone?: "terra" | "plum";
};

export function ProgressMetric({
  label,
  percent,
  tone = "terra",
}: ProgressMetricProps) {
  const value = Math.min(100, Math.max(0, Math.round(percent)));
  const segments = 12;
  const filledCount =
    value === 0
      ? 0
      : Math.max(1, Math.min(segments, Math.round((value / 100) * segments)));
  const fill = tone === "plum" ? "bg-ink-plum" : "bg-accent-terracotta";

  const barRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(barRef, { once: true, amount: "some" });
  const prefersReduced = useReducedMotion();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm font-medium text-ink-plum">
        <span>{label}</span>
        <span className="tabular-nums font-semibold">{value}%</span>
      </div>
      <div
        ref={barRef}
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        className="flex gap-1"
      >
        {Array.from({ length: segments }, (_, i) => {
          const isFilled = i < filledCount;
          return (
            <div
              key={i}
              className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F1DED5]"
            >
              {isFilled && (
                <motion.span
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: isInView || prefersReduced ? 1 : 0 }}
                  transition={{
                    duration: prefersReduced ? 0 : 0.32,
                    delay: prefersReduced ? 0 : i * 0.025,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={`block h-full w-full origin-left rounded-full ${fill}`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
