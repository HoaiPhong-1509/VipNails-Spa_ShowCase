import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, MapPin, Phone, Star } from "lucide-react";
import { SITE_ORIGIN } from "@/lib/constants/site";
import { ScrollReveal } from "../../components/public/ScrollReveal";
import { SignatureServicesSection } from "../../components/public/SignatureServicesSection";
import { ActionLink } from "../../components/public/ActionLink";

export const metadata: Metadata = {
  title: "Welcome to VIP Nails & Spa",
  description:
    "Experience premium nail care and spa services in a relaxing, warm environment at VIP Nails & Spa. Book your appointment today.",
  alternates: {
    canonical: new URL("/", SITE_ORIGIN).toString(),
  },
};

type Service = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  durationMinutes: number | null;
};

type ServiceCategory = {
  id: string;
  name: string;
  services: Service[];
};

type BusinessInfoResponse = {
  settings: {
    businessName: string;
    phone: string | null;
    addressLine1: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  };
  hours: Array<{
    dayOfWeek: string;
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }>;
};

interface MediaImage {
  id?: string;
  filename: string;
  altText?: string | null;
}

export const revalidate = 60;

export default async function HomePage() {
  let categories: ServiceCategory[] = [];
  let businessData: BusinessInfoResponse | null = null;
  let featuredImages: MediaImage[] = [];
  let heroImage: MediaImage | null = null;

  const apiBase = process.env.API_URL || "http://localhost:3001";
  const isDev = process.env.NODE_ENV !== "production";
  const fetchOptions: RequestInit = isDev
    ? { cache: "no-store" }
    : { next: { revalidate: 60 } };

  try {
    const [servicesRes, businessRes, mediaRes, heroRes] = await Promise.all([
      fetch(`${apiBase}/api/public/services`, fetchOptions),
      fetch(`${apiBase}/api/public/business`, fetchOptions),
      fetch(`${apiBase}/api/public/media/gallery/featured`, fetchOptions),
      fetch(`${apiBase}/api/public/media/hero`, fetchOptions),
    ]);

    if (servicesRes.ok) {
      try { categories = await servicesRes.json(); } catch {}
    }
    if (businessRes.ok) {
      try { businessData = await businessRes.json(); } catch {}
    }
    if (mediaRes && mediaRes.ok) {
      try { featuredImages = await mediaRes.json(); } catch {}
    }
    if (heroRes && heroRes.ok) {
      try { heroImage = await heroRes.json(); } catch {}
    }
  } catch (error) {
    console.error("Failed to fetch public data:", error);
  }

  const settings = businessData?.settings || ({} as Partial<BusinessInfoResponse["settings"]>);
  const businessName = settings.businessName || "VIP Nails & Spa";

  return (
    <div className="overflow-hidden">
      {/* 1. HERO SECTION */}
      <section className="bg-background pt-4 pb-12 sm:pt-5 sm:pb-16 lg:pb-16">
        <div className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6">
          {/* Panoramic Hero Banner */}
          <div className="relative w-full overflow-hidden rounded-2xl border border-default bg-surface-subtle flex flex-col sm:flex-row sm:items-center sm:min-h-[300px] md:min-h-[340px] lg:h-[clamp(340px,52vh,460px)]">
            <div className="relative h-48 w-full shrink-0 overflow-hidden sm:absolute sm:inset-0 sm:h-full">
              <Image
                src={heroImage && heroImage.filename ? `/media/${heroImage.filename}` : "/hero.png"}
                alt={heroImage?.altText || "Premium Nail & Spa Services in Metropolis, NY"}
                fill
                priority
                unoptimized={!!heroImage}
                className="object-cover object-right sm:object-center"
                sizes="(max-width: 1440px) 100vw, 1440px"
              />
            </div>
            <div className="relative z-10 w-full bg-surface-subtle px-5 py-5 border-t border-default sm:bg-transparent sm:border-t-0 sm:px-10 sm:py-10 lg:px-14">
              <h1 className="sm:max-w-[48%] lg:max-w-[42%] text-2xl sm:text-4xl lg:text-[46px] font-display font-extrabold text-primary leading-[1.12] tracking-tight text-left">
                Premium Nail &amp;{" "}
                <span className="text-accent">Spa Services</span>{" "}
                in Metropolis, NY
              </h1>
            </div>
          </div>

          {/* Value Proposition & Primary CTAs */}
          <div className="mt-8 sm:mt-10 max-w-3xl mx-auto text-center">
            <p className="text-base sm:text-lg md:text-xl font-medium text-foreground leading-relaxed">
              Experience professional manicures, pedicures, nail care, and relaxing spa treatments at{" "}
              <span className="font-bold text-primary">{businessName}</span> in Metropolis, NY. Book your appointment today.
            </p>
            <div className="mt-6 sm:mt-7 flex flex-col sm:flex-row gap-3.5 justify-center items-stretch sm:items-center">
              <ActionLink href="/book" variant="brand" size="lg">
                <span>Book Appointment</span>
                <ArrowRight size={17} />
              </ActionLink>
              <ActionLink href="/services" variant="secondary" size="lg">
                View Our Services
              </ActionLink>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SIGNATURE SERVICES PREVIEW */}
      <SignatureServicesSection categories={categories} />

      {/* 3. GALLERY / EXPERIENCE SHOWCASE */}
      <section className="py-16 sm:py-24 bg-primary text-background">
        <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            <ScrollReveal>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold mb-6 leading-tight text-background">
                More than a service. <br />An experience.
              </h2>
              <p className="text-background/80 text-base sm:text-lg mb-8 leading-relaxed max-w-lg">
                We invite you to step away from the rush of daily life. Enjoy dedicated care, a tranquil atmosphere, and pampering treatments designed to help you relax and recharge.
              </p>
              <ActionLink href="/gallery" variant="outline-dark" size="md">
                <span>View Our Gallery</span>
                <ArrowRight size={16} />
              </ActionLink>
            </ScrollReveal>

            <ScrollReveal delay={150} className="grid grid-cols-2 gap-4 h-full">
              {([
                {
                  index: 0,
                  fallbackAlt: "Salon Experience 1",
                  label: "Featured Work",
                  frameClass: "aspect-[3/4] col-span-1 row-span-2",
                  padClass: "p-5",
                },
                {
                  index: 1,
                  fallbackAlt: "Salon Experience 2",
                  label: "Manicures",
                  frameClass: "aspect-square col-span-1 row-span-1",
                  padClass: "p-4",
                },
                {
                  index: 2,
                  fallbackAlt: "Salon Experience 3",
                  label: "Spa Pedicures",
                  frameClass: "aspect-square col-span-1 row-span-1",
                  padClass: "p-4",
                },
              ] as const).map((slot) => {
                const img = featuredImages[slot.index];
                return (
                  <div
                    key={slot.label}
                    className={`relative rounded-xl overflow-hidden bg-background/10 border border-background/25 ${slot.frameClass}`}
                  >
                    {img ? (
                      <Image
                        src={`/media/${img.filename}`}
                        alt={img.altText || slot.fallbackAlt}
                        fill
                        unoptimized
                        className="object-cover hover:scale-105 transition-transform duration-700"
                      />
                    ) : (
                      <div className={`w-full h-full flex flex-col justify-end gap-2 ${slot.padClass}`}>
                        <span className="h-0.5 w-6 bg-book" aria-hidden="true" />
                        <span className="text-xs font-semibold uppercase tracking-[0.14em] text-background/90">
                          {slot.label}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* 4. GUEST CARE & VISIT INFO + FINAL BOOKING CTA */}
      <section className="py-16 sm:py-20 bg-background">
        <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center rounded-2xl border border-default bg-surface-subtle p-6 sm:p-10 lg:p-12">
            <div className="lg:col-span-7">
              <h2 className="text-3xl sm:text-4xl font-display font-bold text-primary mb-3.5">
                Ready to relax?
              </h2>
              <p className="text-base sm:text-lg text-muted leading-relaxed max-w-xl mb-7">
                Join us at {businessName}. We look forward to welcoming you.
              </p>

              <div className="flex flex-col sm:flex-row gap-3">
                <ActionLink href="/book" variant="brand" size="lg">
                  <span>Book Your Visit</span>
                  <ArrowRight size={17} />
                </ActionLink>
                <ActionLink href="/location" variant="secondary" size="lg">
                  Location &amp; Hours
                </ActionLink>
              </div>
            </div>

            <div className="lg:col-span-5 divide-y divide-default border-t border-default pt-6 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-10">
              {([
                {
                  href: "/location",
                  icon: MapPin,
                  title: settings.addressLine1 || "123 Main Street",
                  subtitle: `${settings.city || "Metropolis"}, ${settings.state || "NY"} ${settings.postalCode || "10001"}`,
                },
                {
                  href: "/contact",
                  icon: Phone,
                  title: settings.phone || "(555) 010-0199",
                  subtitle: "Contact & directions",
                },
                {
                  href: "/reviews",
                  icon: Star,
                  title: "Guest Reviews",
                  subtitle: "See client experiences",
                },
              ] as const).map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Icon
                        size={18}
                        className="shrink-0 text-muted group-hover:text-primary transition-colors"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm sm:text-base font-semibold text-primary group-hover:text-accent transition-colors truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-muted mt-0.5 truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      size={16}
                      className="shrink-0 text-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
