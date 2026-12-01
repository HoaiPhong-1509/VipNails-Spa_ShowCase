"use client";

import React, { useEffect, useState } from "react";
import { fetchApi } from "../../../lib/api-client";
import { ArrowUpRight } from "lucide-react";
import { Facebook, Instagram } from "../../../components/icons/brand-icons";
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
};

export default function ContactPage() {
  const [data, setData] = useState<BusinessInfoResponse | null>(null);

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then(setData)
      .catch(() => {});
  }, []);

  const settings = data?.settings || ({} as Partial<BusinessInfoResponse["settings"]>);

  const GOOGLE_MAPS_LINK = "https://www.google.com/maps/search/?api=1&query=123%20Main%20Street%2C%20Metropolis%2C%20NY%2010001";
  const GOOGLE_MAPS_EMBED_URL =
    "https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d6259.6485259648325!2d-81.5409442!3d35.2798112!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x885721d69c2937cf%3A0x55087791687685f4!2sVIP%20Nails%20%26%20Spa!5e1!3m2!1svi!2s!4v1789487061679!5m2!1svi!2s";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 overflow-hidden">
      {/* Top Header Section */}
      <ScrollReveal className="mb-10 md:mb-12">
        <span className="text-accent text-xs font-semibold tracking-[0.2em] uppercase mb-3 block">
          INQUIRIES &amp; SALON VISITS
        </span>
        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-sans text-primary font-bold tracking-tight leading-tight">
          Get in Touch
        </h1>
      </ScrollReveal>

      {/* Subtle Hairline Divider */}
      <div className="border-b border-default mb-10 md:mb-12" />

      {/* 4-Item Contact Grid */}
      <ScrollReveal
        delay={50}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 md:pb-12 border-b border-default"
      >
        {/* Telephone */}
        <div>
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-muted uppercase mb-2">
            TELEPHONE
          </p>
          {settings.phone ? (
            <a
              href={`tel:${settings.phone}`}
              className="text-xl sm:text-2xl font-sans font-bold text-primary hover:text-accent transition-colors block"
              aria-label={`Call VIP Nails & Spa at ${settings.phone}`}
            >
              {settings.phone}
            </a>
          ) : (
            <p className="text-xl sm:text-2xl font-sans font-bold text-primary">
              +1-555-010-0199
            </p>
          )}
        </div>

        {/* Email Correspondence */}
        <div>
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-muted uppercase mb-2">
            EMAIL CORRESPONDENCE
          </p>
          {settings.email ? (
            <a
              href={`mailto:${settings.email}`}
              className="text-xl sm:text-2xl font-sans font-bold text-primary hover:text-accent transition-colors block break-all"
              aria-label={`Email VIP Nails & Spa at ${settings.email}`}
            >
              {settings.email}
            </a>
          ) : (
            <p className="text-xl sm:text-2xl font-sans font-bold text-primary break-all">
              hello@example.com
            </p>
          )}
        </div>

        {/* Studio Location */}
        <div>
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-muted uppercase mb-2">
            STUDIO LOCATION
          </p>
          <p className="text-xl sm:text-2xl font-sans font-bold text-primary">
            {settings.addressLine1 || "123 Main Street"}
          </p>
          <p className="text-sm sm:text-base text-muted mt-1">
            {settings.city || "Metropolis"}, {settings.state || "NC"} {settings.postalCode || "10001"}
          </p>
        </div>

        {/* Social Channels with Icons */}
        <div>
          <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-muted uppercase mb-2">
            SOCIAL CHANNELS
          </p>
          <div className="space-y-2.5">
            <a
              href="https://www.instagram.com/vip.nailsandspa299/"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-2 text-base font-semibold text-primary hover:text-accent transition-colors"
              aria-label="Follow VIP Nails & Spa on Instagram"
            >
              <Instagram
                size={18}
                className="text-primary group-hover:text-accent transition-colors shrink-0"
              />
              <span>Instagram</span>
              <span className="text-xs font-normal text-muted">(@vip.nailsandspa299)</span>
              <ArrowUpRight
                size={14}
                className="text-muted group-hover:text-accent group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </a>
            <a
              href="https://www.facebook.com/profile.php?id=61594362775308"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-2 text-base font-semibold text-primary hover:text-accent transition-colors"
              aria-label="Follow VIP Nails & Spa on Facebook"
            >
              <Facebook
                size={18}
                className="text-primary group-hover:text-accent transition-colors shrink-0"
              />
              <span>Facebook</span>
              <span className="text-xs font-normal text-muted">(VIP Nails &amp; Spa)</span>
              <ArrowUpRight
                size={14}
                className="text-muted group-hover:text-accent group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all"
              />
            </a>
          </div>
        </div>
      </ScrollReveal>

      {/* Map Section */}
      <ScrollReveal delay={100} className="pt-10 md:pt-12">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <h2 className="text-2xl sm:text-3xl font-sans font-bold text-primary">
            Find Our Salon
          </h2>
          <a
            href={GOOGLE_MAPS_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-accent transition-colors focus:outline-none rounded-sm py-1"
            aria-label="Open VIP Nails & Spa in Google Maps"
          >
            <span>Open in Google Maps</span>
            <ArrowUpRight size={16} />
          </a>
        </div>
        <div className="w-full h-80 sm:h-96 md:h-[460px] rounded-2xl overflow-hidden border border-default shadow-sm bg-surface">
          <iframe
            src={GOOGLE_MAPS_EMBED_URL}
            width="100%"
            height="100%"
            style={{ border: 0 }}
            allowFullScreen={false}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            title="VIP Nails & Spa location map"
            className="w-full h-full"
          />
        </div>
      </ScrollReveal>
    </div>
  );
}
