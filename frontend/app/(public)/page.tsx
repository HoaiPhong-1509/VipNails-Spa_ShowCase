import { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ScrollReveal } from "../../components/public/ScrollReveal";
import { SignatureServicesSection } from "../../components/public/SignatureServicesSection";

export const metadata: Metadata = {
  title: "Welcome to VIP Nails & Spa",
  description: "Experience premium nail care and spa services in a relaxing, warm environment at VIP Nails & Spa. Book your appointment today.",
  alternates: {
    canonical: "/",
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

  const apiBase = process.env.API_URL || 'http://localhost:3001';
  const isDev = process.env.NODE_ENV !== 'production';
  const fetchOptions: RequestInit = isDev
    ? { cache: 'no-store' }
    : { next: { revalidate: 60 } };

  try {
    const [servicesRes, businessRes, mediaRes, heroRes] = await Promise.all([
      fetch(`${apiBase}/api/public/services`, fetchOptions),
      fetch(`${apiBase}/api/public/business`, fetchOptions),
      fetch(`${apiBase}/api/public/media/gallery/featured`, fetchOptions),
      fetch(`${apiBase}/api/public/media/hero`, fetchOptions)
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

  const settings = businessData?.settings || {} as Partial<BusinessInfoResponse["settings"]>;

  return (
    <div className="overflow-hidden">
      {/* 1. HERO SECTION */}
      <section className="relative min-h-[100svh] flex items-center justify-start overflow-hidden">
        {/* Background Image Layer */}
        <div className="absolute inset-0 w-full h-full z-0">
          <Image
            src={heroImage && heroImage.filename ? `/media/${heroImage.filename}` : "/hero.png"}
            alt={heroImage?.altText || "Premium Nail & Spa Services in Metropolis, NY"}
            fill
            priority
            unoptimized={!!heroImage}
            className="object-cover object-center"
            sizes="100vw"
          />

          {/* Top Scrim (Protects Header Logo & Navigation Menu on bright hero images) */}
          <div className="absolute top-0 left-0 right-0 h-40 sm:h-48 bg-gradient-to-b from-black/85 via-black/45 to-transparent pointer-events-none" />

          {/* Left Scrim (Protects Left-aligned H1, Description & Buttons from bright background) */}
          <div className="absolute inset-y-0 left-0 w-full md:w-[65%] lg:w-[50%] bg-gradient-to-r from-black/90 via-black/60 to-transparent pointer-events-none" />
        </div>

        {/* Content Layer (Aligned Left, aligned with Header max-w-7xl) */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16 md:pt-36 md:pb-20 flex flex-col items-start text-left">
          <div className="max-w-2xl lg:max-w-xl xl:max-w-2xl">
            <ScrollReveal>
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif font-bold text-white mb-6 leading-tight drop-shadow-lg text-left">
                Premium Nail &amp; Spa Services in Metropolis, NY
              </h1>
            </ScrollReveal>
            <ScrollReveal delay={150}>
              <p className="text-sm sm:text-base text-stone-200 mb-8 sm:mb-10 leading-relaxed drop-shadow-sm text-left max-w-xl">
                Experience professional manicures, pedicures, nail care, and relaxing spa treatments at VIP Nails &amp; Spa in Metropolis, NY. Book your appointment today.
              </p>
            </ScrollReveal>
            <ScrollReveal delay={300}>
              <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 justify-start items-stretch sm:items-center">
                <Link
                  href="/book"
                  className="bg-yellow-400 text-black hover:bg-yellow-300 active:scale-[0.98] px-8 sm:px-10 py-4 rounded-md font-semibold transition-all text-center shadow-lg hover:shadow-xl hover:shadow-yellow-400/25 hover:-translate-y-0.5 focus:outline-none"
                >
                  Book Appointment
                </Link>
                <Link
                  href="/services"
                  className="bg-transparent border border-white/50 hover:border-white text-white hover:bg-white hover:text-primary px-8 sm:px-10 py-4 rounded-md font-medium transition-all text-center hover:-translate-y-0.5 focus:outline-none"
                >
                  View Our Menu
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* 2. SIGNATURE SERVICES */}
      <SignatureServicesSection categories={categories} />

      {/* 4. VISUAL / EXPERIENCE SHOWCASE */}
      <section className="py-24 md:py-32 bg-primary text-surface relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <ScrollReveal>
              <h2 className="text-3xl md:text-5xl font-sans font-semibold mb-6 leading-tight text-white">
                More than a service. <br />An experience.
              </h2>
              <p className="text-[#E6DDD2] text-lg mb-8 leading-relaxed max-w-lg">
                We invite you to step away from the rush of daily life. Enjoy dedicated care, a tranquil atmosphere, and pampering treatments designed to help you relax and recharge.
              </p>
              <Link href="/gallery" className="inline-flex items-center gap-2 border border-[#8C7A70] hover:border-yellow-400 hover:bg-yellow-400 hover:text-black px-8 py-3 rounded-md font-medium transition-all">
                View Our Gallery
              </Link>
            </ScrollReveal>

            <ScrollReveal delay={200} className="grid grid-cols-2 gap-4 h-full">
              {/* Slot 1: Tall image */}
              <div className="relative rounded-md overflow-hidden bg-stone-800/40 aspect-[3/4] col-span-1 row-span-2 shadow-xl">
                {featuredImages[0] && (
                  <Image
                    src={`/media/${featuredImages[0].filename}`}
                    alt={featuredImages[0].altText || "Salon Experience 1"}
                    fill
                    unoptimized
                    className="object-cover hover:scale-105 transition-transform duration-700"
                  />
                )}
              </div>
              
              {/* Slot 2: Square image top right */}
              <div className="relative rounded-md overflow-hidden bg-stone-800/40 aspect-square col-span-1 row-span-1 shadow-lg">
                {featuredImages[1] && (
                  <Image
                    src={`/media/${featuredImages[1].filename}`}
                    alt={featuredImages[1].altText || "Salon Experience 2"}
                    fill
                    unoptimized
                    className="object-cover hover:scale-105 transition-transform duration-700"
                  />
                )}
              </div>
              
              {/* Slot 3: Square image bottom right */}
              <div className="relative rounded-md overflow-hidden bg-stone-800/40 aspect-square col-span-1 row-span-1 shadow-lg">
                {featuredImages[2] && (
                  <Image
                    src={`/media/${featuredImages[2].filename}`}
                    alt={featuredImages[2].altText || "Salon Experience 3"}
                    fill
                    unoptimized
                    className="object-cover hover:scale-105 transition-transform duration-700"
                  />
                )}
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* 5. FINAL CTA / LOCATION SUMMARY */}
      <section className="py-24 bg-background border-t border-default">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <ScrollReveal>
            <h2 className="text-3xl md:text-4xl font-sans font-semibold text-primary mb-6">Ready to relax?</h2>
            <p className="text-lg text-muted mb-10">
              Join us at {settings.businessName || "VIP Nails & Spa"}. We look forward to welcoming you.
            </p>
            <Link 
              href="/book" 
              className="bg-yellow-400 text-black hover:bg-yellow-300 active:scale-[0.98] px-10 py-5 rounded-md font-semibold text-lg transition-all inline-block shadow-lg hover:shadow-xl hover:shadow-yellow-400/25 hover:-translate-y-0.5 focus:outline-none"
            >
              Book Your Visit
            </Link>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
}
