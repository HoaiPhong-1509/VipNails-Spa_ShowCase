"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";

export type RawService = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  cardPrice?: string;
  priceType?: "FIXED" | "STARTING_AT" | "VARIES";
  durationMinutes: number | null;
  variantName?: string | null;
  categoryId?: string;
};

export type RawCategory = {
  id: string;
  name: string;
  services: RawService[];
};

export type SignatureService = {
  id: string;
  name: string;
  categoryName: string;
  description: string | null;
  tagline: string;
  price: string;
  priceType: "FIXED" | "STARTING_AT" | "VARIES";
  durationMinutes: number | null;
  variantName?: string | null;
  image: string;
};

interface SignatureServicesSectionProps {
  categories: RawCategory[];
}

export function SignatureServicesSection({ categories }: SignatureServicesSectionProps) {
  // Curated flagship signature treatments matching user original assets
  const SIGNATURE_CONFIG = useMemo(
    () => [
      {
        searchKeywords: ["vip spa pedicure"],
        displayName: "VIP Spa Pedicure",
        tagline: "Relax and rejuvenate with our premium pedicure.",
        image: "/services-homepage/VIP Spa Pedicure.png",
        preferredVariant: null,
      },
      {
        searchKeywords: ["deluxe manicure"],
        displayName: "Deluxe Manicure",
        tagline: "A classic manicure for healthy and beautiful nails.",
        image: "/services-homepage/Deluxe Manicure.png",
        preferredVariant: null,
      },
      {
        searchKeywords: ["hot stone pedicure", "hot stone"],
        displayName: "Hot Stone Pedicure",
        tagline: "Melt away stress with soothing hot stones.",
        image: "/services-homepage/Hot Stone Pedicure.png",
        preferredVariant: null,
      },
      {
        searchKeywords: ["paraffin wax pedicure", "paraffin"],
        displayName: "Paraffin Wax Pedicure",
        tagline: "Deep moisture for soft, silky feet.",
        image: "/services-homepage/Paraffin Wax Pedicure.png",
        preferredVariant: null,
      },
      {
        searchKeywords: ["gel manicure"],
        displayName: "Gel Manicure",
        tagline: "Long-lasting shine with a flawless finish.",
        image: "/services-homepage/Gel Manicure.png",
        preferredVariant: null,
      },
      {
        searchKeywords: ["organic pedicure"],
        displayName: "Organic Pedicure",
        tagline: "Natural care for healthy, beautiful feet.",
        image: "/services-homepage/Organic Pedicure.png",
        preferredVariant: "Regular",
      },
      {
        searchKeywords: ["solar ombre", "ombre"],
        displayName: "Solar Ombre",
        tagline: "Stunning gradient nails for a modern look.",
        image: "/services-homepage/Solar Ombre.png",
        preferredVariant: "Full Set",
      },
      {
        searchKeywords: ["dip nail", "dip nails", "dip with tip"],
        displayName: "Dip Nail",
        tagline: "Durable, lightweight and beautiful.",
        image: "/services-homepage/Dip Nails.png",
        preferredVariant: "Full Set",
      },
    ],
    []
  );

  // Build the list of flagship signature services strictly from real database records
  const displayedServices: SignatureService[] = useMemo(() => {
    if (!categories || categories.length === 0) return [];

    const allServices: RawService[] = [];
    for (const cat of categories) {
      if (!cat.services) continue;
      for (const s of cat.services) {
        allServices.push({ ...s, categoryId: cat.id });
      }
    }

    const selected: SignatureService[] = [];
    const usedIds = new Set<string>();

    for (const cfg of SIGNATURE_CONFIG) {
      // Find matching service from real database
      const match = allServices.find((s) => {
        if (usedIds.has(s.id)) return false;
        const nameLower = s.name.toLowerCase();
        const matchesKeyword = cfg.searchKeywords.some((kw) => nameLower.includes(kw));
        if (!matchesKeyword) return false;
        if (cfg.preferredVariant && s.variantName) {
          return s.variantName.toLowerCase().includes(cfg.preferredVariant.toLowerCase());
        }
        return true;
      });

      if (match) {
        selected.push({
          id: match.id,
          name: cfg.displayName,
          categoryName: "Signature Services",
          description: match.description,
          tagline: cfg.tagline,
          price: match.price,
          priceType: (match.priceType as "FIXED" | "STARTING_AT" | "VARIES") || "STARTING_AT",
          durationMinutes: match.durationMinutes,
          variantName: match.variantName || null,
          image: cfg.image,
        });
        usedIds.add(match.id);
      }
    }

    // Fallback: If any service was not matched directly, backfill from database
    if (selected.length < 8) {
      for (const s of allServices) {
        if (!usedIds.has(s.id) && selected.length < 8) {
          const cfg = SIGNATURE_CONFIG[selected.length] || SIGNATURE_CONFIG[0];
          selected.push({
            id: s.id,
            name: s.name,
            categoryName: "Services",
            description: s.description,
            tagline: cfg.tagline,
            price: s.price,
            priceType: (s.priceType as "FIXED" | "STARTING_AT" | "VARIES") || "STARTING_AT",
            durationMinutes: s.durationMinutes,
            variantName: s.variantName || null,
            image: cfg.image,
          });
          usedIds.add(s.id);
        }
      }
    }

    return selected.slice(0, 8);
  }, [categories, SIGNATURE_CONFIG]);

  if (displayedServices.length === 0) {
    return null;
  }

  const renderServiceCard = (service: SignatureService) => {
    const isStartingAt = service.priceType === "STARTING_AT";
    const isVaries = service.priceType === "VARIES";
    const priceDisplay = isVaries 
      ? "Varies" 
      : `${isStartingAt ? "From " : ""}$${Number(service.price).toFixed(2)}`;

    return (
      <Link
        key={service.id}
        href="/book"
        className="snap-start group relative flex flex-col justify-between p-4 sm:p-4.5 rounded-2xl border border-[#F2E5D4] hover:border-[#D97706]/70 shadow-[0_4px_20px_-4px_rgba(217,119,6,0.06)] hover:shadow-[0_12px_28px_-6px_rgba(217,119,6,0.16)] hover:-translate-y-0.5 transition-all duration-300 w-full h-[142px] sm:h-[148px] overflow-hidden bg-[#FFFCF8] focus:outline-none"
      >
        {/* User's Original Background Image (Right-aligned, leaving left space naturally) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl z-0">
          <Image
            src={service.image}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
            className="object-cover object-right group-hover:scale-105 transition-transform duration-500 select-none"
            priority={false}
          />
          {/* Subtle soft gradient on the left so typography is always 100% crisp and readable */}
          <div className="absolute inset-y-0 left-0 w-[66%] sm:w-[62%] bg-gradient-to-r from-[#FFFCF8] via-[#FFFCF8]/90 via-75% to-transparent pointer-events-none" />
        </div>

        {/* Left: Service Information */}
        <div className="relative z-10 flex flex-col justify-between h-full max-w-[64%] sm:max-w-[60%]">
          <div>
            <h3 className="font-sans font-bold text-[16px] sm:text-[18px] text-[#261C19] group-hover:text-[#B45309] transition-colors leading-snug tracking-tight">
              {service.name}
            </h3>

            <p className="text-[11px] sm:text-[12px] text-[#786C65] leading-relaxed mt-1 line-clamp-2">
              {service.tagline}
            </p>
          </div>

          {/* Price & Pill-Shaped Arrow Button inline */}
          <div className="flex items-center gap-2 pt-1">
            <span className="font-sans font-bold text-xs sm:text-[14.5px] text-[#D97706] tracking-tight whitespace-nowrap">
              {priceDisplay}
            </span>
            <div className="w-9 sm:w-10 h-5 sm:h-5.5 rounded-full bg-[#D97706] group-hover:bg-[#B45309] text-white flex items-center justify-center transition-all shadow-xs group-hover:scale-105 shrink-0">
              <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <section 
      aria-label="Signature Services"
      className="py-12 sm:py-14 md:py-16 bg-gradient-to-b from-background via-white to-background relative overflow-hidden"
    >
      {/* Decorative ambient background accent */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[260px] bg-gradient-to-r from-amber-200/20 via-amber-100/30 to-amber-200/20 rounded-full blur-3xl pointer-events-none -z-0" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 md:mb-8 gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-sans font-bold text-[#261C19] tracking-tight leading-tight">
                Signature <span className="font-serif italic font-normal text-[#C88A2C]">Services</span>
              </h2>
            </div>

            {/* View All Services Outline Pill Button */}
            <Link 
              href="/services" 
              className="border border-[#E5D7C5] hover:border-[#C88A2C] text-[#382A25] hover:text-[#B45309] bg-white/70 hover:bg-white text-xs sm:text-sm font-semibold rounded-full px-4 sm:px-5 py-2 inline-flex items-center gap-2 shadow-2xs transition-all shrink-0 self-start sm:self-auto"
            >
              <span>View All Services</span>
              <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>
        </ScrollReveal>

        {/* Mobile: 3 rows horizontal swipeable grid | Tablet: 2 cols | Desktop: 2 rows of 4 cols */}
        <ScrollReveal delay={100}>
          <div 
            tabIndex={0}
            role="region"
            aria-label="Signature services list"
            className="grid grid-flow-col grid-rows-3 auto-cols-[84%] overflow-x-auto snap-x snap-mandatory scroll-pl-4 no-scrollbar -mx-4 px-4 py-2 -my-2 sm:mx-0 sm:px-0 sm:py-0 sm:my-0 sm:grid-flow-row sm:grid-rows-none sm:auto-cols-auto sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible gap-3.5 sm:gap-4 lg:gap-4.5 focus:outline-none"
          >
            {displayedServices.map(renderServiceCard)}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
