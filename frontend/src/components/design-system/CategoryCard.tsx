import Image from "next/image";

type CategoryCardProps = {
  title: string;
  description?: string;
  image: string;
  alt: string;
};

export function CategoryCard({
  title,
  description,
  image,
  alt,
}: CategoryCardProps) {
  return (
    <article className="overflow-hidden rounded-2xl border border-border-warm bg-surface-ivory">
      <div className="relative aspect-[4/3]">
        <Image
          src={image}
          alt={alt}
          fill
          sizes="(max-width: 768px) 100vw, 33vw"
          className="object-cover"
        />
      </div>
      <div className="p-4 sm:p-5">
        <h3 className="font-sans text-lg font-semibold text-ink-plum">
          {title}
        </h3>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-ink-body">
            {description}
          </p>
        )}
      </div>
    </article>
  );
}
