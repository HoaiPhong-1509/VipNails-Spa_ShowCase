"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";

export type ServiceItem = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  priceType: "FIXED" | "STARTING_AT" | "VARIES";
  durationMinutes: number | null;
  variantName?: string | null;
};

export type ServiceCategoryItem = {
  id: string;
  name: string;
  services: ServiceItem[];
};

interface ServicesCatalogProps {
  categories: ServiceCategoryItem[];
}

function formatPrice(price: string, priceType: ServiceItem["priceType"]): string {
  if (priceType === "VARIES") return "Varies";
  const numeric = Number(price);
  const formatted = Number.isFinite(numeric) ? `$${numeric.toFixed(2)}` : `$${price}`;
  return priceType === "STARTING_AT" ? `From ${formatted}` : formatted;
}

const SERVICE_CARD_CLASS =
  "flex flex-col justify-between rounded-lg bg-[#FFFCF8] border border-[#F2E5D4] p-5 sm:p-6 shadow-[0_2px_14px_-4px_rgba(38,28,25,0.05)]";

function getFilterButtonClass(isActive: boolean): string {
  return `shrink-0 inline-flex items-center justify-center rounded-md px-4 sm:px-5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold border whitespace-nowrap transition-all duration-200 cursor-pointer focus:outline-none active:scale-[0.98] ${
    isActive
      ? "bg-[#261C19] text-[#FFFCF8] border-[#261C19] shadow-sm"
      : "bg-[#FFFCF8] text-[#382A25] border-[#E6DDD2] hover:border-[#D97706] hover:text-[#B45309]"
  }`;
}

export function ServicesCatalog({ categories }: ServicesCatalogProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");

  const visibleCategories = useMemo(() => {
    if (selectedCategoryId === "ALL") return categories;
    return categories.filter((cat) => cat.id === selectedCategoryId);
  }, [categories, selectedCategoryId]);

  return (
    <section
      aria-label="Service menu"
      className="py-12 sm:py-16 md:py-20 bg-gradient-to-b from-background via-[#FFFCF8]/60 to-background"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Title */}
        <header className="text-center max-w-2xl mx-auto mb-7 sm:mb-9">
          <h1 className="text-4xl md:text-5xl font-sans text-primary mb-4 font-bold">
            Our Services
          </h1>
          <p className="text-sm sm:text-base text-[#786C65] leading-relaxed">
            Curated nail care, soothing pedicures, and bespoke enhancements crafted for lasting beauty.
          </p>
        </header>

        {/* Category Filter Buttons (All + 5 Categories, single horizontal scrollable row on mobile) */}
        {categories.length > 0 && (
          <div
            role="group"
            aria-label="Filter services by category"
            className="flex flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-2 sm:gap-2.5 overflow-x-auto sm:overflow-visible no-scrollbar -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 mb-9 sm:mb-14"
          >
            <button
              type="button"
              onClick={() => setSelectedCategoryId("ALL")}
              aria-pressed={selectedCategoryId === "ALL"}
              className={getFilterButtonClass(selectedCategoryId === "ALL")}
            >
              All
            </button>

            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                aria-pressed={selectedCategoryId === cat.id}
                className={getFilterButtonClass(selectedCategoryId === cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Services List by Category */}
        <div className="space-y-12 sm:space-y-14">
          {visibleCategories.map((cat) => {
            const groupedServices: Record<string, ServiceItem[]> = {};
            cat.services.forEach((s) => {
              if (!groupedServices[s.name]) groupedServices[s.name] = [];
              groupedServices[s.name].push(s);
            });

            const groupedEntries = Object.entries(groupedServices);

            return (
              <div key={cat.id} className="scroll-mt-24">
                {/* Category Heading */}
                <div className="flex items-center gap-4 mb-6">
                  <h2 className="text-xl sm:text-2xl font-sans font-bold text-[#261C19] tracking-tight">
                    {cat.name}
                  </h2>
                  <div className="flex-1 h-px bg-[#E6DDD2]" />
                  <span className="text-xs font-medium text-[#786C65] whitespace-nowrap">
                    {groupedEntries.length} {groupedEntries.length === 1 ? "treatment" : "treatments"}
                  </span>
                </div>

                {/* Service Cards Grid */}
                {cat.services.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    {groupedEntries.map(([groupName, svcs]) => {
                      const isGrouped = svcs.length > 1 || !!svcs[0].variantName;

                      if (!isGrouped) {
                        const svc = svcs[0];
                        return (
                          <article
                            key={svc.id}
                            className={SERVICE_CARD_CLASS}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-4">
                                <h3 className="font-sans font-bold text-base sm:text-[17px] text-[#261C19] leading-snug">
                                  {svc.name}
                                </h3>
                                <span className="font-sans font-bold text-base sm:text-[17px] text-[#D97706] tracking-tight whitespace-nowrap shrink-0">
                                  {formatPrice(svc.price, svc.priceType)}
                                </span>
                              </div>

                              {svc.description && (
                                <p className="text-[11px] sm:text-xs text-[#786C65] leading-relaxed mt-2">
                                  {svc.description}
                                </p>
                              )}
                            </div>

                            {svc.durationMinutes && svc.durationMinutes > 0 ? (
                              <div className="mt-4 pt-3 border-t border-[#F2E5D4]/70 flex items-center">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#786C65]">
                                  <Clock size={13} className="text-[#C88A2C]" />
                                  <span>{svc.durationMinutes} min</span>
                                </span>
                              </div>
                            ) : null}
                          </article>
                        );
                      }

                      // Multi-variant or variant-labeled service card
                      const firstDesc = svcs[0]?.description?.trim() || null;
                      const allSameDesc =
                        !!firstDesc &&
                        svcs.every((s) => (s.description?.trim() || null) === firstDesc);

                      return (
                        <article
                          key={groupName}
                          className={SERVICE_CARD_CLASS}
                        >
                          <div>
                            <h3 className="font-sans font-bold text-base sm:text-[17px] text-[#261C19] leading-snug">
                              {groupName}
                            </h3>

                            {allSameDesc && firstDesc && (
                              <p className="text-[11px] sm:text-xs text-[#786C65] leading-relaxed mt-2">
                                {firstDesc}
                              </p>
                            )}

                            <div className="mt-3.5 space-y-2">
                              {svcs.map((svc) => (
                                <div
                                  key={svc.id}
                                  className="rounded-md bg-[#FAF6F0]/80 border border-[#F2E5D4]/70 px-3.5 py-2.5"
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center flex-wrap gap-2 min-w-0">
                                      <span className="text-xs sm:text-sm font-semibold text-[#382A25]">
                                        {svc.variantName || "Standard"}
                                      </span>
                                      {svc.durationMinutes && svc.durationMinutes > 0 ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#786C65]">
                                          <Clock size={12} className="text-[#C88A2C]" />
                                          <span>{svc.durationMinutes} min</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    <span className="font-sans font-bold text-sm sm:text-[15px] text-[#D97706] tracking-tight whitespace-nowrap shrink-0">
                                      {formatPrice(svc.price, svc.priceType)}
                                    </span>
                                  </div>

                                  {!allSameDesc && svc.description && (
                                    <p className="text-[11px] sm:text-xs text-[#786C65] leading-relaxed mt-1.5">
                                      {svc.description}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[#786C65] text-sm italic">
                    No services available in this category at this time.
                  </p>
                )}
              </div>
            );
          })}

          {categories.length === 0 && (
            <div className="text-center text-[#786C65] py-14 rounded-lg bg-[#FFFCF8] border border-[#F2E5D4]">
              The service menu is currently being updated. Please check back later.
            </div>
          )}
        </div>

        {/* Bottom Booking Banner */}
        {categories.length > 0 && (
          <div className="mt-14 sm:mt-16 rounded-lg bg-[#261C19] text-[#FFFCF8] p-7 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-md">
            <div>
              <h2 className="text-2xl sm:text-3xl font-sans font-bold tracking-tight">
                Ready to pamper yourself?
              </h2>
              <p className="text-sm sm:text-base text-[#E6DDD2] mt-1.5 max-w-xl">
                Choose your favorite treatments and reserve a relaxing visit with our team.
              </p>
            </div>
            <Link
              href="/book"
              className="inline-flex items-center gap-2 rounded-md bg-yellow-400 hover:bg-yellow-300 text-black font-semibold text-sm px-6 py-3 transition-all shadow-sm hover:-translate-y-0.5 active:scale-[0.98] shrink-0 focus:outline-none"
            >
              <span>Book Appointment</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

