import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ActionLink } from "./ActionLink";

interface HomeHeroProps {
  businessName: string;
  city: string;
  state: string;
  heroImage: {
    filename: string;
    altText?: string | null;
  } | null;
}

export function HomeHero({
  businessName,
  city,
  state,
  heroImage,
}: HomeHeroProps) {
  const imageSrc =
    heroImage && heroImage.filename ? `/media/${heroImage.filename}` : "/hero-banner.png";
  const imageAlt =
    heroImage?.altText || `Premium Nail & Spa Services in ${city}, ${state}`;

  return (
    <section
      data-hero-surface="dark"
      aria-label="Welcome"
      className="relative w-full overflow-hidden bg-[#00172e]"
    >
      {/* Mobile & Tablet Top Photo */}
      <div className="relative lg:hidden w-full h-64 sm:h-80 overflow-hidden">
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          priority
          unoptimized={!!heroImage}
          className="object-cover object-right"
          sizes="(max-width: 639px) 580px, 720px"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#00172e] to-transparent pointer-events-none"
          aria-hidden="true"
        />
      </div>

      {/* Desktop Full-Bleed Panoramic Background */}
      <div className="hidden lg:block absolute inset-0">
        <div className="relative h-full w-full max-w-[1920px] mx-auto">
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            priority
            unoptimized={!!heroImage}
            className={
              heroImage
                ? "object-cover object-center"
                : "object-cover object-right xl:object-[58%_center]"
            }
            sizes="(max-width: 1920px) 99vw, 1920px"
          />
          {!heroImage ? (
            <div
              className="absolute inset-y-0 left-0 w-[38%] bg-gradient-to-r from-[#00172e] from-35% via-[#00172e]/80 via-70% to-transparent pointer-events-none"
              aria-hidden="true"
            />
          ) : (
            <div
              className="absolute inset-y-0 left-0 w-[56%] bg-gradient-to-br from-[#00172e] via-[#00172e] to-[#001d38] [clip-path:polygon(0_0,100%_0,87%_100%,0_100%)] pointer-events-none"
              aria-hidden="true"
            />
          )}
        </div>
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 py-9 sm:py-12 lg:py-0 lg:min-h-[calc(100svh-70px)] flex items-stretch">
        <div className="w-full lg:w-[55%] xl:w-[57%] min-[1400px]:w-[56%] flex items-stretch justify-between gap-4">
          {/* Copy & Primary CTA */}
          <div className="flex flex-col justify-center items-start max-w-[500px] lg:py-12">
            <h1 className="font-display font-extrabold tracking-tight leading-[0.98] text-[40px] sm:text-[52px] lg:text-[60px] xl:text-[68px]">
              <span className="block text-white">Premium</span>
              <span className="block text-brand text-[48px] sm:text-[62px] lg:text-[70px] xl:text-[76px] min-[1400px]:text-[82px] leading-[1.02] whitespace-nowrap">
                Nail &amp; Spa
              </span>
              <span className="block text-white">Services</span>
            </h1>

            <p className="mt-4 text-sm sm:text-base lg:text-[17px] font-semibold uppercase tracking-[0.34em] text-white/95">
              IN {city}, {state}
            </p>

            <p className="mt-4 text-sm sm:text-[15px] text-white/85 leading-relaxed max-w-[360px]">
              Experience professional manicures, pedicures, nail care, and relaxing spa treatments at{" "}
              <strong className="font-bold text-white whitespace-nowrap">{businessName}.</strong>
            </p>

            <div className="mt-7">
              <ActionLink href="/book" variant="outline-white" size="lg" className="px-7">
                <span>Book Appointment</span>
                <ArrowRight size={17} aria-hidden="true" />
              </ActionLink>
            </div>
          </div>

          {/* Vertical Decorative Brand Watermark */}
          <div
            aria-hidden="true"
            className="hidden xl:flex items-stretch justify-end gap-0.5 shrink-0 select-none pointer-events-none py-2.5"
          >
            <span className="[writing-mode:vertical-rl] rotate-180 font-display font-black uppercase leading-[0.82] tracking-[-0.03em] text-[#4E7AA6]/50 text-[clamp(86px,13svh,122px)] self-center">
              VIP NAILS
            </span>
            <span className="[writing-mode:vertical-rl] rotate-180 font-display font-black uppercase leading-[0.82] tracking-[-0.03em] text-[#4E7AA6]/50 text-[clamp(80px,12svh,112px)] self-start">
              &amp; SPA
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
