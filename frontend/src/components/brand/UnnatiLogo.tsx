import Link from "next/link";
import { UnnatiMark } from "./UnnatiMark";

export type UnnatiLogoProps = {
  href?: string;
  size?: number;
  className?: string;
};

export function UnnatiLogo({
  href = "/",
  size = 40,
  className = "",
}: UnnatiLogoProps) {
  return (
    <Link
      href={href}
      aria-label="UNNATI home"
      className={`inline-flex cursor-pointer items-center gap-2.5 text-ink-plum rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 ${className}`}
    >
      <UnnatiMark size={size} />
      <span className="font-serif text-2xl font-semibold tracking-wide text-ink-plum sm:text-[1.75rem]">
        UNNATI
      </span>
    </Link>
  );
}
