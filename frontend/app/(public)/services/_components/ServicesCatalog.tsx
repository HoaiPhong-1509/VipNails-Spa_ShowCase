"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, Clock } from "lucide-react";
import { ChipGroup } from "../../../../components/ui/ChipGroup";
import { PageHero } from "../../../../components/public/PageHero";
import { ActionLink } from "../../../../components/public/ActionLink";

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
  "flex flex-col justify-between rounded-xl bg-surface border border-default p-5 sm:p-6";

export function ServicesCatalog({ categories }: ServicesCatalogProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");

  const visibleCategories = useMemo(() => {
    if (selectedCategoryId === "ALL") return categories;
    return categories.filter((cat) => cat.id === selectedCategoryId);
  }, [categories, selectedCategoryId]);

  const categoryChipOptions = useMemo(
    () => [
      { value: "ALL", label: "All Services" },
      ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
    ],
    [categories],
  );

  return (
    <section aria-label="Service menu" className="py-12 sm:py-16 md:py-20 bg-background">
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6">
        <PageHero
          title="Our Services"
        />

        {/* Category Filter Chips (UIArc ChipGroup) */}
        {categories.length > 0 && (
          <div className="mt-7 mb-10 sm:mb-12">
            <ChipGroup
              label="Filter services by category"
              multiple={false}
              options={categoryChipOptions}
              value={[selectedCategoryId]}
              onValueChange={(next) => {
                setSelectedCategoryId(next[0] ?? "ALL");
              }}
            />
          </div>
        )}

        {/* Services List by Category */}
        <div className="space-y-12 sm:space-y-14 mt-8">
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
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-primary tracking-tight">
                    {cat.name}
                  </h2>
                  <div className="flex-1 h-px bg-default" />
                  <span className="text-xs font-medium text-subtle whitespace-nowrap tabular-nums">
                    {groupedEntries.length} {groupedEntries.length === 1 ? "treatment" : "treatments"}
                  </span>
                </div>

                {cat.services.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    {groupedEntries.map(([groupName, svcs]) => {
                      const isGrouped = svcs.length > 1 || !!svcs[0].variantName;

                      if (!isGrouped) {
                        const svc = svcs[0];
                        return (
                          <article key={svc.id} className={SERVICE_CARD_CLASS}>
                            <div>
                              <div className="flex items-start justify-between gap-4">
                                <h3 className="font-sans font-bold text-base sm:text-[17px] text-foreground leading-snug">
                                  {svc.name}
                                </h3>
                                <span className="font-sans font-bold text-base sm:text-[17px] text-accent tracking-tight whitespace-nowrap shrink-0 tabular-nums">
                                  {formatPrice(svc.price, svc.priceType)}
                                </span>
                              </div>

                              {svc.description && (
                                <p className="text-xs text-subtle leading-relaxed mt-2">
                                  {svc.description}
                                </p>
                              )}
                            </div>

                            {svc.durationMinutes && svc.durationMinutes > 0 ? (
                              <div className="mt-4 pt-3 border-t border-default flex items-center">
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-subtle">
                                  <Clock size={13} className="text-accent" />
                                  <span>{svc.durationMinutes} min</span>
                                </span>
                              </div>
                            ) : null}
                          </article>
                        );
                      }

                      const firstDesc = svcs[0]?.description?.trim() || null;
                      const allSameDesc =
                        !!firstDesc &&
                        svcs.every((s) => (s.description?.trim() || null) === firstDesc);

                      return (
                        <article key={groupName} className={SERVICE_CARD_CLASS}>
                          <div>
                            <h3 className="font-sans font-bold text-base sm:text-[17px] text-foreground leading-snug">
                              {groupName}
                            </h3>

                            {allSameDesc && firstDesc && (
                              <p className="text-xs text-subtle leading-relaxed mt-2">
                                {firstDesc}
                              </p>
                            )}

                            <div className="mt-3.5 space-y-2">
                              {svcs.map((svc) => (
                                <div
                                  key={svc.id}
                                  className="rounded-lg bg-surface-subtle px-3.5 py-2.5"
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center flex-wrap gap-2 min-w-0">
                                      <span className="text-xs sm:text-sm font-semibold text-foreground">
                                        {svc.variantName || "Standard"}
                                      </span>
                                      {svc.durationMinutes && svc.durationMinutes > 0 ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                                          <Clock size={12} className="text-accent" />
                                          <span>{svc.durationMinutes} min</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    <span className="font-sans font-bold text-sm sm:text-[15px] text-accent tracking-tight whitespace-nowrap shrink-0 tabular-nums">
                                      {formatPrice(svc.price, svc.priceType)}
                                    </span>
                                  </div>

                                  {!allSameDesc && svc.description && (
                                    <p className="text-xs text-muted leading-relaxed mt-1.5">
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
                  <p className="text-subtle text-sm italic">
                    No services available in this category at this time.
                  </p>
                )}
              </div>
            );
          })}

          {categories.length === 0 && (
            <div className="text-center text-muted py-14 rounded-xl bg-surface-subtle border border-default">
              The service menu is currently being updated. Please check back later.
            </div>
          )}
        </div>

        {/* Bottom Booking Banner */}
        {categories.length > 0 && (
          <div data-dark-surface="true" className="mt-14 sm:mt-16 rounded-2xl bg-[#00172e] text-background p-7 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
                Ready to pamper yourself?
              </h2>
              <p className="text-sm sm:text-base text-background/80 mt-1.5 max-w-xl">
                Choose your favorite treatments and reserve a relaxing visit with our team.
              </p>
            </div>
            <ActionLink href="/book" variant="brand" size="lg" className="shrink-0">
              <span>Book Appointment</span>
              <ArrowRight size={16} />
            </ActionLink>
          </div>
        )}
      </div>
    </section>
  );
}
