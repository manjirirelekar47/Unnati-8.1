import Image from "next/image";

export type CollagePanel = {
  src: string;
  alt: string;
};

type AsymmetricPhotoFrameProps =
  | {
      panels: [CollagePanel, CollagePanel, CollagePanel];
      src?: never;
      alt?: never;
      mirror?: boolean;
    }
  | {
      panels?: never;
      src: string;
      alt: string;
      mirror?: boolean;
    };

export function AsymmetricPhotoFrame(props: AsymmetricPhotoFrameProps) {
  if ("panels" in props && props.panels) {
    const [left, center, right] = props.panels;
    return (
      <div className="relative isolate mx-auto w-full max-w-xl overflow-hidden py-6">
        {/* Single generous blush-pink organic petal/arch backdrop anchoring all 3 photos */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-2 bottom-2 -z-10 rounded-[46%_54%_48%_52%/56%_44%_56%_44%] bg-[#F3A8AC]/55 sm:inset-x-6"
        />

        {/* Cohesive 3-panel fanned cutout collage */}
        <div className="flex items-center justify-center -space-x-1.5 px-2 sm:-space-x-2.5">
          {/* Left panel (Garments) */}
          <div className="w-[33.5%] shrink-0 -rotate-2 md:-rotate-3">
            <div className="collage-card collage-card-left relative aspect-[3/4] overflow-hidden rounded-[40px_16px_16px_40px] border-4 border-canvas-peach bg-surface-ivory">
              <Image
                src={left.src}
                alt={left.alt}
                fill
                priority
                sizes="(max-width: 768px) 34vw, 18vw"
                className="object-cover object-top"
              />
            </div>
          </div>

          {/* Center panel (Food products) */}
          <div className="relative z-10 w-[36%] shrink-0 -translate-y-2">
            <div className="collage-card collage-card-center relative aspect-[3/4.2] overflow-hidden rounded-[36px] border-4 border-canvas-peach bg-surface-ivory shadow-md shadow-[#4E1A2B]/10">
              <Image
                src={center.src}
                alt={center.alt}
                fill
                priority
                sizes="(max-width: 768px) 36vw, 20vw"
                className="object-cover object-top"
              />
            </div>
          </div>

          {/* Right panel (Handmade crafts) */}
          <div className="w-[33.5%] shrink-0 rotate-2 md:rotate-3">
            <div className="collage-card collage-card-right relative aspect-[3/4] overflow-hidden rounded-[16px_40px_40px_16px] border-4 border-canvas-peach bg-surface-ivory">
              <Image
                src={right.src}
                alt={right.alt}
                fill
                priority
                sizes="(max-width: 768px) 34vw, 18vw"
                className="object-cover object-top"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative isolate mx-auto aspect-[5/4] w-full max-w-xl">
      <div
        aria-hidden="true"
        className={`absolute inset-0 rounded-[28%_12%_28%_12%] bg-accent-blush ${
          props.mirror ? "-rotate-3 -translate-x-3" : "rotate-3 translate-x-3"
        }`}
      />
      <div className="absolute inset-2 overflow-hidden rounded-[28%_12%_28%_12%] border border-border-warm bg-surface-ivory">
        <Image
          src={props.src}
          alt={props.alt}
          fill
          priority
          sizes="(max-width: 768px) 100vw, 50vw"
          className="object-cover object-top"
        />
      </div>
    </div>
  );
}
