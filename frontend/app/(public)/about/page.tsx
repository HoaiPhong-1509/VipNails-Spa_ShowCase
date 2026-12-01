import { Metadata } from "next";
import Image from "next/image";
import { ScrollReveal } from "../../../components/public/ScrollReveal";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "About Us",
  description: "Learn about our philosophy of relaxation and professional care.",
  alternates: {
    canonical: "/about",
  },
};

type PublicMedia = { id: string; filename: string; altText: string | null; width: number; height: number; sortOrder?: number; };

export default async function AboutPage() {
  let aboutImage: PublicMedia | null = null;
  try {
    const apiBase = process.env.API_URL || 'http://localhost:3001';
    const res = await fetch(`${apiBase}/api/public/media/about`, { next: { revalidate: 60 } });
    if (res.ok) {
      aboutImage = await res.json();
    }
  } catch (error) {
    console.error("Failed to fetch about image:", error);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 overflow-hidden">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
        <ScrollReveal>
          <h1 className="text-4xl md:text-5xl font-sans text-primary mb-8 leading-tight font-bold">
            A Focus on Care
          </h1>
          <div className="prose prose-stone max-w-none text-muted space-y-6 text-lg">
            <p>
              Welcome to VIP Nails & Spa. We provide professional nail and spa services to our local community.
            </p>
            <p>
              Every detail of our salon has been designed with your comfort in mind. From our warm, elegant decor to our rigorous cleaning protocols, we aim to offer a relaxing and welcoming environment.
            </p>
            <p>
              Our team listens to your needs, ensuring that every treatment is tailored to you. We focus on detail-oriented care to deliver beautiful results that you can trust.
            </p>
          </div>
        </ScrollReveal>
        <ScrollReveal delay={200} className="bg-secondary/20 rounded-md aspect-[4/5] flex items-center justify-center relative overflow-hidden shadow-sm">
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
            <span className="text-muted font-medium">Salon Interior Placeholder</span>
          )}
        </ScrollReveal>
      </div>
    </div>
  );
}