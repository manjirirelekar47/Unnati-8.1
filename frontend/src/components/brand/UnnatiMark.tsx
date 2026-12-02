export type UnnatiMarkProps = {
  size?: number;
  mono?: boolean;
  className?: string;
};

/**
 * Community Bloom mark: three abstract women/arches forming an open lotus bloom.
 * Sector-neutral, clean at favicon and header sizes.
 */
export function UnnatiMark({
  size = 40,
  mono = false,
  className,
}: UnnatiMarkProps) {
  const plum = mono ? "currentColor" : "#4E1A2B";
  const terra = mono ? "currentColor" : "#C9736D";
  const blush = mono ? "currentColor" : "#F3A8AC";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="UNNATI symbol"
      fill="none"
      className={className}
    >
      {/* Outer soft lower petals */}
      <path
        d="M44 82 C25 81 13 69 10 53 C25 54 38 64 46 80 Z"
        fill={blush}
      />
      <path
        d="M56 82 C75 81 87 69 90 53 C75 54 62 64 54 80 Z"
        fill={blush}
      />

      {/* Side figures / petals in Terracotta */}
      <circle cx="31" cy="30" r="6.5" fill={terra} />
      <path
        d="M47 80 C31 74 21 59 23 41 C35 45 43 58 48 78 Z"
        fill={terra}
      />
      <circle cx="69" cy="30" r="6.5" fill={terra} />
      <path
        d="M53 80 C69 74 79 59 77 41 C65 45 57 58 52 78 Z"
        fill={terra}
      />

      {/* Center figure / petal in Ink Plum */}
      <circle cx="50" cy="21" r="7.5" fill={plum} />
      <path
        d="M50 32 C39 44 39 64 50 81 C61 64 61 44 50 32 Z"
        fill={plum}
      />
    </svg>
  );
}
