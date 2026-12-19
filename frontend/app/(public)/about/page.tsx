import { Metadata } from "next";
import Image from "next/image";
import { ScrollReveal } from "../../../components/public/ScrollReveal";
import { PageHero } from "../../../components/public/PageHero";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "About Us",
  description: "Learn about our philosophy of relaxation and professional care.",
  alternates: {
    canonical: "/about",
  },
};

type PublicMedia = {
  id: string;
  filename: string;
  altText: string | null;
  width: number;
  height: number;
  sortOrder?: number;
};

export default async function AboutPage() {
  let aboutImage: PublicMedia | null = null;
  try {
    const apiBase = process.env.API_URL || "http://localhost:3001";
    const res = await fetch(`${apiBase}/api/public/media/about`, { next: { revalidate: 60 } });
    if (res.ok) {
      aboutImage = await res.json();
    }
  } catch (error) {
    console.error("Failed to fetch about image:", error);
  }

  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-12 sm:py-16 md:py-20 overflow-hidden">
      <PageHero
        title="A Focus on Care"
        className="mb-10 sm:mb-14"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        <ScrollReveal className="lg:col-span-6">
          <div className="space-y-5 text-base sm:text-lg text-subtle leading-relaxed">
            <p className="text-foreground font-medium">
              Welcome to VIP Nails &amp; Spa. We provide professional nail and spa services to our local community.
            </p>
            <p>
              Every detail of our salon has been designed with your comfort in mind. From our warm, elegant decor to our rigorous cleaning protocols, we aim to offer a relaxing and welcoming environment.
            </p>
            <p>
              Our team listens to your needs, ensuring that every treatment is tailored to you. We focus on detail-oriented care to deliver beautiful results that you can trust.
            </p>
          </div>
        </ScrollReveal>

        <ScrollReveal
          delay={150}
          className="lg:col-span-6 bg-surface-subtle border border-default rounded-2xl aspect-[5/4] flex items-center justify-center relative overflow-hidden"
        >
          {aboutImage ? (
            <Image
              src={`/media/${aboutImage.filename}`}
              alt={aboutImage.altText || "Salon Interior"}
              fill
              unoptimized
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          ) : (
            <span className="text-muted text-sm font-medium">Salon Interior Placeholder</span>
          )}
        </ScrollReveal>
      </div>
    </div>
  );
}
