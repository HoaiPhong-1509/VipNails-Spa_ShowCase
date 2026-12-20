"use client";

import React, { useEffect, useState } from "react";
import { ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";
import { fetchApi } from "../../../lib/api-client";
import { Facebook, Instagram } from "../../../components/icons/brand-icons";
import { ScrollReveal } from "../../../components/public/ScrollReveal";
import { PageHero } from "../../../components/public/PageHero";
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
};

export default function ContactPage() {
  const [data, setData] = useState<BusinessInfoResponse | null>(null);

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then(setData)
      .catch(() => {});
  }, []);

  const settings = data?.settings || ({} as Partial<BusinessInfoResponse["settings"]>);
  const displayPhone = settings.phone || "+1-555-010-0199";
  const displayEmail = settings.email || "hello@example.com";
  const displayAddress = `${settings.addressLine1 || "123 Main Street"}, ${settings.city || "Metropolis"}, ${settings.state || "NY"} ${settings.postalCode || "10001"}`;

  const GOOGLE_MAPS_EMBED_URL =
    "https://maps.google.com/maps?q=123+Main+Street,+Metropolis,+NY+10001&output=embed";

  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-12 sm:py-16 md:py-20 overflow-hidden">
      <PageHero
        title="Get in Touch"
        className="mb-10 md:mb-12"
      />

      {/* 4-Card Contact Grid */}
      <ScrollReveal
        delay={50}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 pb-10 md:pb-12 border-b border-default"
      >
        {/* Telephone */}
        <div className="rounded-xl bg-surface-subtle border border-default p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted uppercase mb-2.5">
              <Phone size={14} className="text-accent" />
              <span>TELEPHONE</span>
            </div>
            {settings.phone ? (
              <a
                href={`tel:${settings.phone}`}
                className="text-lg sm:text-xl font-sans font-bold text-primary hover:text-accent transition-colors block"
                aria-label={`Call VIP Nails & Spa at ${settings.phone}`}
              >
                {settings.phone}
              </a>
            ) : (
              <p className="text-lg sm:text-xl font-sans font-bold text-primary">
                +1-555-010-0199
              </p>
            )}
          </div>
          <CopyButton value={displayPhone} label="Copy phone" className="rounded-none" />
        </div>

        {/* Email Correspondence */}
        <div className="rounded-xl bg-surface-subtle border border-default p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted uppercase mb-2.5">
              <Mail size={14} className="text-accent" />
              <span>EMAIL CORRESPONDENCE</span>
            </div>
            {settings.email ? (
              <a
                href={`mailto:${settings.email}`}
                className="text-base sm:text-lg font-sans font-bold text-primary hover:text-accent transition-colors block break-all"
                aria-label={`Email VIP Nails & Spa at ${settings.email}`}
              >
                {settings.email}
              </a>
            ) : (
              <p className="text-base sm:text-lg font-sans font-bold text-primary break-all">
                hello@example.com
              </p>
            )}
          </div>
          <CopyButton value={displayEmail} label="Copy email" className="rounded-none" />
        </div>

        {/* Studio Location */}
        <div className="rounded-xl bg-surface-subtle border border-default p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted uppercase mb-2.5">
              <MapPin size={14} className="text-accent" />
              <span>STUDIO LOCATION</span>
            </div>
            <p className="text-lg sm:text-xl font-sans font-bold text-primary">
              {settings.addressLine1 || "123 Main Street"}
            </p>
            <p className="text-sm text-muted mt-1">
              {settings.city || "Metropolis"}, {settings.state || "NY"} {settings.postalCode || "10001"}
            </p>
          </div>
          <CopyButton value={displayAddress} label="Copy address" className="rounded-none" />
        </div>

        {/* Social Channels */}
        <div className="rounded-xl bg-surface-subtle border border-default p-5">
          <p className="text-xs font-semibold tracking-wider text-muted uppercase mb-3">
            SOCIAL CHANNELS
          </p>
          <div className="space-y-2.5">
            <a
              href="https://www.instagram.com/example-vip-nails-spa/"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-2 rounded-none bg-surface border border-default hover:border-primary px-3 py-2.5 text-sm font-semibold text-primary transition-colors"
              aria-label="Follow VIP Nails & Spa on Instagram"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Instagram size={16} className="text-primary shrink-0" />
                <span className="truncate">Instagram</span>
              </span>
              <ArrowUpRight size={14} className="text-subtle group-hover:text-primary shrink-0" />
            </a>
            <a
              href="https://www.facebook.com/example-vip-nails-spa"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-2 rounded-none bg-surface border border-default hover:border-primary px-3 py-2.5 text-sm font-semibold text-primary transition-colors"
              aria-label="Follow VIP Nails & Spa on Facebook"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Facebook size={16} className="text-primary shrink-0" />
                <span className="truncate">Facebook</span>
              </span>
              <ArrowUpRight size={14} className="text-subtle group-hover:text-primary shrink-0" />
            </a>
          </div>
        </div>
      </ScrollReveal>

      {/* Map Section */}
      <ScrollReveal delay={100} className="pt-10 md:pt-12">
        <div className="mb-6">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-primary">
            Find Our Salon
          </h2>
        </div>
        <div className="w-full h-80 sm:h-96 md:h-[460px] rounded-2xl overflow-hidden border border-default bg-surface-subtle">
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
