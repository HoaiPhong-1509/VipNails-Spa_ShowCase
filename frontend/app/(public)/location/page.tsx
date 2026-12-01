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

  const GOOGLE_MAPS_ADDRESS_URL = "https://www.google.com/maps/search/?api=1&query=123%20Main%20Street%2C%20Metropolis%2C%20NY%2010001";
  const GOOGLE_MAPS_EMBED_URL =
    "https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d6259.6485259648325!2d-81.5409442!3d35.2798112!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x885721d69c2937cf%3A0x55087791687685f4!2sVIP%20Nails%20%26%20Spa!5e1!3m2!1svi!2s!4v1789487061679!5m2!1svi!2s";

  // Determine current day of week (0 = Sunday, 1 = Monday, ...) after client mount
  const currentDayIndex = useSyncExternalStore(
    emptySubscribe,
    getClientDay,
    getServerDay
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 overflow-hidden">
      {/* Header Section */}
      <ScrollReveal className="mb-10 md:mb-12">
        <span className="text-accent text-xs font-semibold tracking-[0.2em] uppercase mb-3 block">
          LOCATION &amp; SALON HOURS
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-sans text-primary font-bold tracking-tight leading-tight">
          Visit Us
        </h1>
      </ScrollReveal>

      {/* Hairline Divider */}
      <div className="border-b border-default mb-8 sm:mb-10" />

      {/* Main Satellite Map View with Floating Custom Cards */}
      <ScrollReveal delay={50}>
        <div className="relative w-full h-[640px] sm:h-[700px] lg:h-[760px] rounded-xl sm:rounded-2xl overflow-hidden border border-default shadow-lg bg-stone-900">
          {/* Interactive Google Maps Satellite Embed Container */}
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

          {/* Subtle gradient vignette at the bottom for contrast (fades out when hours card is collapsed) */}
          <div
            className={`absolute inset-x-0 bottom-0 h-64 sm:h-72 bg-gradient-to-t from-black/55 via-black/20 to-transparent pointer-events-none z-10 transition-opacity duration-300 ${
              isHoursOpen ? "opacity-100" : "opacity-0"
            }`}
          />

          {/* Floating Opening Hours Card Overlay */}
          <div
            className={`absolute bottom-3 left-3 right-3 sm:bottom-6 sm:left-6 sm:right-6 md:bottom-8 md:left-8 md:right-8 z-20 pointer-events-auto transition-all duration-300 transform ${
              isHoursOpen
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8 pointer-events-none"
            }`}
          >
            <div className="bg-white rounded-xl sm:rounded-2xl p-5 sm:p-6 md:p-8 shadow-2xl border border-default/40 text-foreground">
              {/* Card Header Row */}
              <div className="flex items-center justify-between pb-4 border-b border-default/60">
                <h2 className="text-xl sm:text-2xl font-sans font-bold text-primary leading-tight">
                  Opening Hours
                </h2>

                <button
                  type="button"
                  onClick={() => setIsHoursOpen(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-muted hover:text-primary hover:bg-stone-100 transition-colors cursor-pointer"
                  aria-label="Thu gọn giờ mở cửa"
                  title="Thu gọn giờ mở cửa"
                >
                  <span>Thu gọn</span>
                  <ChevronDown size={16} />
                </button>
              </div>

              {/* 7-Day Horizontal Schedule Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3 md:gap-3.5 mt-5">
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
                      className={`p-3 sm:p-3.5 md:p-4 rounded-lg text-center border transition-all bg-[#F6F6F6] ${
                        isToday
                          ? "border-accent/50 shadow-xs"
                          : "border-default/50"
                      }`}
                    >
                      <p className="text-[11px] sm:text-xs font-bold tracking-wider text-muted uppercase">
                        {day.label}
                      </p>

                      {isClosed ? (
                        <div className="mt-2.5">
                          <span className="inline-block px-2.5 py-1 rounded-md bg-rose-100 text-rose-700 font-bold text-[10px] sm:text-xs uppercase tracking-wide">
                            CLOSED
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs sm:text-[13px] font-bold text-primary tracking-tight whitespace-nowrap mt-2.5">
                          {openTime} – {closeTime}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Compact Floating Re-Open Button (Centered at bottom to never overlap Google's native corner controls) */}
          {!isHoursOpen && (
            <button
              type="button"
              onClick={() => setIsHoursOpen(true)}
              className="absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/95 backdrop-blur-md hover:bg-white text-primary text-xs sm:text-sm font-semibold shadow-xl border border-default/60 transition-all hover:scale-[1.02] cursor-pointer pointer-events-auto whitespace-nowrap"
              aria-label="Xem giờ mở cửa"
            >
              <Calendar size={15} className="text-accent" />
              <span>Xem giờ mở cửa</span>
              <ChevronUp size={15} className="text-muted" />
            </button>
          )}
        </div>

        {/* Footer info below the satellite map box */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-4 px-2 text-xs text-muted">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-stone-800 text-stone-200 text-[11px] font-medium shadow-xs">
              <MapPin size={12} className="text-accent" />
              <span>Google Satellite View</span>
            </span>
          </div>

          <a
            href={GOOGLE_MAPS_ADDRESS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary transition-colors inline-flex items-center gap-1 font-medium"
            aria-label="View 123 Main Street, Metropolis, NY in Google Maps"
          >
            <span>123 Main Street, Metropolis, NY 10001</span>
            <ArrowUpRight size={13} />
          </a>
        </div>
      </ScrollReveal>
    </div>
  );
}
