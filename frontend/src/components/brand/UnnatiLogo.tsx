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
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-ink-plum rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-plum focus-visible:ring-offset-2 sm:gap-2.5 ${className}`}
    >
      <UnnatiMark size={size} className="size-7 shrink-0 sm:size-10" />
      <span className="font-serif text-lg font-semibold tracking-wide text-ink-plum sm:text-[1.75rem]">
        UNNATI
      </span>
    </Link>
  );
}
