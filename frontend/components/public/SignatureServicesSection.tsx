"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";
import { ActionLink } from "./ActionLink";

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
        className="snap-start group relative flex flex-col justify-between p-4 sm:p-5 rounded-xl shadow-xs hover:shadow-md transition-all duration-200 w-full h-[146px] sm:h-[154px] overflow-hidden bg-surface"
      >
        {/* Background Image (Right-aligned) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl z-0">
          <Image
            src={service.image}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
            className="object-cover object-right group-hover:scale-105 transition-transform duration-500 select-none"
            priority={false}
          />
          <div className="absolute inset-y-0 left-0 w-[84%] sm:w-[80%] bg-gradient-to-r from-surface from-18% via-surface/82 via-48% to-transparent pointer-events-none" />
        </div>

        {/* Service Details */}
        <div className="relative z-10 flex flex-col justify-between h-full max-w-[66%] sm:max-w-[62%]">
          <div>
            <h3 className="font-sans font-bold text-[15px] sm:text-[17px] text-foreground leading-snug tracking-tight">
              {service.name}
            </h3>
            <p className="text-xs text-muted leading-relaxed mt-1 line-clamp-2">
              {service.tagline}
            </p>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <span className="font-sans font-bold text-xs sm:text-sm text-accent tracking-tight whitespace-nowrap tabular-nums">
              {priceDisplay}
            </span>
            <span className="w-8 h-5 rounded-full bg-book group-hover:bg-book-hover text-on-book flex items-center justify-center transition-colors shrink-0">
              <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <section
      aria-label="Signature Services"
      className="py-14 sm:py-16 md:py-20 bg-surface-subtle"
    >
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 md:mb-10 gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-display font-bold text-primary tracking-tight leading-tight">
                Signature Services
              </h2>
            </div>

            <ActionLink href="/services" variant="secondary" size="sm" className="self-start sm:self-auto">
              <span>View All Services</span>
              <ArrowRight size={14} />
            </ActionLink>
          </div>
        </ScrollReveal>

        <ScrollReveal delay={100}>
          <div
            tabIndex={0}
            role="region"
            aria-label="Signature services list"
            className="grid grid-flow-col grid-rows-3 auto-cols-[84%] overflow-x-auto snap-x snap-mandatory scroll-pl-3.5 no-scrollbar -mx-3.5 px-3.5 py-1 sm:mx-0 sm:px-0 sm:py-0 sm:grid-flow-row sm:grid-rows-none sm:auto-cols-auto sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible gap-3.5 sm:gap-4"
          >
            {displayedServices.map(renderServiceCard)}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
