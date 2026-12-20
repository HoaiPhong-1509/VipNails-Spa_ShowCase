"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { fetchApi } from "../../../lib/api-client";
import {
  MapPin,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Calendar,
} from "lucide-react";
import { ScrollReveal } from "../../../components/public/ScrollReveal";
import { PageHero } from "../../../components/public/PageHero";
import { Button } from "../../../components/ui/Button";
import { CopyButton } from "../../../components/ui/CopyButton";

type BusinessInfoResponse = {
  settings: {
    businessName: string;
    phone: string | null;
    email: string | null;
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

const DAYS_OF_WEEK = [
  { key: "SUNDAY", label: "Sunday" },
  { key: "MONDAY", label: "Monday" },
  { key: "TUESDAY", label: "Tuesday" },
  { key: "WEDNESDAY", label: "Wednesday" },
  { key: "THURSDAY", label: "Thursday" },
  { key: "FRIDAY", label: "Friday" },
  { key: "SATURDAY", label: "Saturday" },
];

const emptySubscribe = () => () => {};
const getClientDay = () => new Date().getDay();
const getServerDay = () => -1;

export default function LocationPage() {
  const [data, setData] = useState<BusinessInfoResponse | null>(null);
  const [isHoursOpen, setIsHoursOpen] = useState(true);

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then(setData)
      .catch(() => {});
  }, []);

  const hours = data?.hours || [];
  const settings = data?.settings || ({} as Partial<BusinessInfoResponse["settings"]>);
  const displayAddress = `${settings.addressLine1 || "123 Main Street"}, ${settings.city || "Metropolis"}, ${settings.state || "NY"} ${settings.postalCode || "10001"}`;

  const GOOGLE_MAPS_ADDRESS_URL = "https://www.google.com/maps/search/?api=1&query=123%20Main%20Street%2C%20Metropolis%2C%20NY%2010001";
  const GOOGLE_MAPS_EMBED_URL =
    "https://maps.google.com/maps?q=123+Main+Street,+Metropolis,+NY+10001&output=embed";

  const currentDayIndex = useSyncExternalStore(
    emptySubscribe,
    getClientDay,
    getServerDay
  );

  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-12 sm:py-16 md:py-20 overflow-hidden">
      <PageHero
        title="Visit Us"
        className="mb-8 sm:mb-10"
      />

      <ScrollReveal delay={50}>
        <div className="relative w-full h-[640px] sm:h-[700px] lg:h-[760px] rounded-2xl overflow-hidden border border-default bg-primary">
          <div className="absolute inset-0 w-full h-full overflow-hidden">
            <iframe
              src={GOOGLE_MAPS_EMBED_URL}
              style={{ border: 0 }}
              allowFullScreen={false}
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              title="VIP Nails & Spa location map"
              className="w-full h-full pointer-events-auto"
            />
          </div>

          <div
            className={`absolute inset-x-0 bottom-0 h-64 sm:h-72 bg-gradient-to-t from-black/55 via-black/20 to-transparent pointer-events-none z-10 transition-opacity duration-300 ${
              isHoursOpen ? "opacity-100" : "opacity-0"
            }`}
          />

          <div
            className={`absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-6 sm:right-6 md:bottom-8 md:left-8 md:right-8 z-20 pointer-events-auto transition-all duration-300 transform ${
              isHoursOpen
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8 pointer-events-none"
            }`}
          >
            <div className="bg-surface rounded-xl sm:rounded-2xl p-5 sm:p-6 md:p-8 shadow-xl border border-default text-foreground">
              <div className="flex items-center justify-between pb-4 border-b border-default">
                <h2 className="text-xl sm:text-2xl font-display font-bold text-primary leading-tight">
                  Opening Hours
                </h2>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="rounded-none"
                  onClick={() => setIsHoursOpen(false)}
                  aria-label="Collapse opening hours"
                >
                  <span>Collapse</span>
                  <ChevronDown size={15} />
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3 mt-5">
                {DAYS_OF_WEEK.map((day, idx) => {
                  const hourItem = hours.find(
                    (h) => h.dayOfWeek.toUpperCase() === day.key
                  );
                  const isClosed = hourItem
                    ? hourItem.isClosed
                    : day.key === "SUNDAY";
                  const openTime =
                    hourItem?.openTime || (isClosed ? null : "10:00");
                  const closeTime =
                    hourItem?.closeTime || (isClosed ? null : "19:00");
                  const isToday = idx === currentDayIndex;

                  return (
                    <div
                      key={day.key}
                      className={`p-3 sm:p-3.5 rounded-xl text-center border transition-colors ${
                        isToday
                          ? "bg-surface-tint border-book"
                          : "bg-surface-subtle border-default"
                      }`}
                    >
                      <p className="text-[11px] sm:text-xs font-bold tracking-wider text-muted uppercase">
                        {day.label}
                      </p>

                      {isClosed ? (
                        <div className="mt-2.5">
                          <span className="inline-block px-2.5 py-1 rounded-md bg-error/10 text-error font-bold text-[10px] sm:text-xs uppercase tracking-wide">
                            CLOSED
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs sm:text-[13px] font-bold text-primary tracking-tight whitespace-nowrap mt-2.5 tabular-nums">
                          {openTime} – {closeTime}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {!isHoursOpen && (
            <div className="absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
              <Button
                type="button"
                variant="secondary"
                size="default"
                onClick={() => setIsHoursOpen(true)}
                className="rounded-none shadow-lg whitespace-nowrap"
                aria-label="View opening hours"
              >
                <Calendar size={15} className="text-accent" />
                <span>View Opening Hours</span>
                <ChevronUp size={15} className="text-subtle" />
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4 px-1 text-xs text-subtle">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-background text-[11px] font-medium">
              <MapPin size={12} className="text-book" />
              <span>Google Satellite View</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={GOOGLE_MAPS_ADDRESS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary transition-colors inline-flex items-center gap-1 font-medium text-foreground"
              aria-label="View 123 Main Street, Metropolis, NY in Google Maps"
            >
              <span>{displayAddress}</span>
              <ArrowUpRight size={13} />
            </a>
            <CopyButton value={displayAddress} label="Copy" className="rounded-none" />
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
}
