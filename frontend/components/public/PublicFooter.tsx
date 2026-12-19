"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { fetchApi } from "../../lib/api-client";
import { MapPin, Phone, Mail, ArrowRight } from "lucide-react";
import { Facebook, Instagram } from "../icons/brand-icons";
import { ActionLink } from "./ActionLink";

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

export function PublicFooter() {
  const [data, setData] = useState<BusinessInfoResponse | null>(null);

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then(setData)
      .catch(() => {});
  }, []);

  const settings = data?.settings || ({} as Partial<BusinessInfoResponse["settings"]>);
  const hours = data?.hours || [];
  const businessName = settings.businessName || "VIP Nails & Spa";

  return (
    <footer className="bg-primary text-background border-t border-background/10">
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-14 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12">
          {/* Brand Column */}
          <div className="md:col-span-5">
            <Image
              src="/logo-ngang.png"
              alt={businessName}
              width={200}
              height={48}
              className="h-11 w-auto object-contain mb-4 filter brightness-0 invert"
            />
            <p className="text-sm text-background/80 leading-relaxed max-w-sm mb-6">
              Professional nail care, soothing pedicures, and attentive spa services in a clean, relaxing environment.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <ActionLink href="/book" variant="brand" size="sm">
                <span>Book Appointment</span>
                <ArrowRight size={14} />
              </ActionLink>
              <a
                href="https://www.facebook.com/example-vip-nails-spa"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-background/20 text-background/85 hover:text-book-hover hover:border-book-hover transition-colors"
                aria-label="Facebook"
              >
                <Facebook size={18} />
              </a>
              <a
                href="https://www.instagram.com/example-vip-nails-spa/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-background/20 text-background/85 hover:text-book-hover hover:border-book-hover transition-colors"
                aria-label="Instagram"
              >
                <Instagram size={18} />
              </a>
            </div>
          </div>

          {/* Contact Column */}
          <div className="md:col-span-4">
            <h4 className="text-book font-semibold mb-4 uppercase tracking-[0.14em] text-xs">
              <Link href="/contact" className="hover:underline">
                Contact Us
              </Link>
            </h4>
            <div className="space-y-3 text-sm text-background/85">
              {settings.addressLine1 && (
                <a
                  href="https://www.google.com/maps/search/?api=1&query=123%20Main%20Street%2C%20Metropolis%2C%20NY%2010001"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-2.5 hover:text-book-hover transition-colors"
                  aria-label="Open VIP Nails & Spa in Google Maps"
                >
                  <MapPin size={17} className="shrink-0 mt-0.5 text-book" />
                  <div>
                    <p>{settings.addressLine1}</p>
                    <p className="text-background/70">
                      {settings.city}, {settings.state} {settings.postalCode}
                    </p>
                  </div>
                </a>
              )}
              {settings.phone && (
                <div>
                  <a
                    href={`tel:${settings.phone}`}
                    className="flex items-center gap-2.5 hover:text-book-hover transition-colors"
                    aria-label={`Call ${settings.phone}`}
                  >
                    <Phone size={17} className="shrink-0 text-book" />
                    <span>{settings.phone}</span>
                  </a>
                </div>
              )}
              {settings.email && (
                <div>
                  <a
                    href={`mailto:${settings.email}`}
                    className="flex items-center gap-2.5 hover:text-book-hover transition-colors break-all"
                    aria-label={`Email ${settings.email}`}
                  >
                    <Mail size={17} className="shrink-0 text-book" />
                    <span>{settings.email}</span>
                  </a>
                </div>
              )}
              {!settings.addressLine1 && !settings.phone && !settings.email && (
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 text-background/80 hover:text-book-hover transition-colors"
                >
                  <span>View salon contact details</span>
                  <ArrowRight size={14} />
                </Link>
              )}
            </div>
          </div>

          {/* Hours Column */}
          <div className="md:col-span-3">
            <h4 className="text-book font-semibold mb-4 uppercase tracking-[0.14em] text-xs">
              <Link href="/location" className="hover:underline">
                Opening Hours
              </Link>
            </h4>
            {hours.length > 0 ? (
              <ul className="space-y-2 text-sm text-background/85">
                {hours.map((h) => (
                  <li key={h.dayOfWeek} className="flex justify-between gap-4">
                    <span className="capitalize text-background/75">
                      {h.dayOfWeek.toLowerCase()}
                    </span>
                    <span className="tabular-nums font-medium">
                      {h.isClosed ? "Closed" : `${h.openTime} – ${h.closeTime}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-background/70">
                <Link href="/location" className="hover:text-book-hover underline">
                  View hours &amp; directions
                </Link>
              </p>
            )}
          </div>
        </div>

        <div className="mt-12 pt-7 border-t border-background/15 text-xs sm:text-sm text-background/75 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div>
            &copy; {new Date().getFullYear()} {businessName}. All rights reserved.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <Link
              href="/terms"
              className="hover:text-book-hover hover:underline transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              href="/privacy"
              className="hover:text-book-hover hover:underline transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href="/accessibility"
              className="hover:text-book-hover hover:underline transition-colors"
            >
              Accessibility
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
