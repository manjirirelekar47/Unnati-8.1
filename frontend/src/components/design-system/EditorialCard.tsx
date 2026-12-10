import type { ReactNode } from "react";

type EditorialCardProps = {
  title: string;
  subtitle: string;
  icon: ReactNode;
  active?: boolean;
  surfaceClassName?: string;
};

export function EditorialCard({
  title,
  subtitle,
  icon,
  active = false,
  surfaceClassName,
}: EditorialCardProps) {
  return (
    <article
      className={`group h-full rounded-2xl border p-7 text-center transition-colors duration-200 ${
        active
          ? "border-accent-terracotta bg-accent-terracotta text-white"
          : surfaceClassName
            ? `${surfaceClassName} text-ink-plum hover:border-accent-terracotta hover:bg-accent-terracotta hover:text-white`
            : "border-border-warm bg-surface-ivory text-ink-plum hover:border-accent-terracotta hover:bg-accent-terracotta hover:text-white"
      }`}
    >
      <div
        className={`mb-4 flex justify-center text-3xl transition-colors duration-200 ${
          active ? "text-white" : "text-ink-plum group-hover:text-white"
        }`}
        aria-hidden="true"
      >
        {icon}
      </div>
      <h3
        className={`font-sans text-lg font-semibold transition-colors duration-200 ${
          active ? "text-white" : "text-ink-plum group-hover:text-white"
        }`}
      >
        {title}
      </h3>
      <p
        className={`mt-2 text-sm leading-relaxed transition-colors duration-200 ${
          active
            ? "text-white/95"
            : "text-ink-body group-hover:text-white/95"
        }`}
      >
        {subtitle}
      </p>
    </article>
  );
}
