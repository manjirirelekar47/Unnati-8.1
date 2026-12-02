type WaveDividerProps = {
  to?: "peach" | "ivory";
  flip?: boolean;
};

export function WaveDivider({ to = "ivory", flip = false }: WaveDividerProps) {
  return (
    <svg
      viewBox="0 0 1440 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block h-10 w-full sm:h-12 ${flip ? "rotate-180" : ""}`}
    >
      <path
        d="M0 30 C360 110 720 -20 1080 35 S1320 65 1440 20 V100 H0Z"
        className={to === "ivory" ? "fill-surface-ivory" : "fill-canvas-peach"}
      />
    </svg>
  );
}
