"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { fetchApi } from "../../lib/api-client";
import { MapPin, Phone, Mail } from "lucide-react";

const FacebookIcon = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
  </svg>
);

const InstagramIcon = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>
  </svg>
);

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

  const settings = data?.settings || {} as Partial<BusinessInfoResponse["settings"]>;
  const hours = data?.hours || [];

  return (
    <footer className="bg-primary text-surface/80 py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-12">
        <div>
          <Image src="/logo-ngang.png" alt={settings.businessName || "VIP NAILS & SPA"} width={200} height={48} className="h-12 w-auto object-contain mb-4 filter brightness-0 invert" />
          <p className="text-sm leading-relaxed max-w-xs mb-6">
            Professional nail care and spa services in a relaxing environment.
          </p>
          <div className="flex gap-4">
            <a
              href="https://www.facebook.com/profile.php?id=61594362775308"
              target="_blank"
              rel="noopener noreferrer"
              className="text-surface/80 hover:text-surface hover:-translate-y-[2px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
              aria-label="Facebook"
            >
              <FacebookIcon size={24} />
            </a>
            <a
              href="https://www.instagram.com/vip.nailsandspa299/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-surface/80 hover:text-surface hover:-translate-y-[2px] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
              aria-label="Instagram"
            >
              <InstagramIcon size={24} />
            </a>
          </div>
        </div>

        <div>
          <h4 className="text-surface font-medium mb-4 uppercase tracking-wider text-sm">
            <Link href="/contact" className="hover:text-surface hover:underline transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm">
              Contact Us
            </Link>
          </h4>
          <div className="space-y-2 text-sm">
            {settings.addressLine1 && (
              <a
                href="https://maps.app.goo.gl/ZJsR6s5WQ4XAxzB17"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 hover:text-surface transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
                aria-label="Open VIP Nails & Spa in Google Maps"
              >
                <MapPin size={18} className="shrink-0 mt-0.5" />
                <div>
                  <p>{settings.addressLine1}</p>
                  <p>{settings.city}, {settings.state} {settings.postalCode}</p>
                </div>
              </a>
            )}
            {settings.phone && (
              <div className="pt-2">
                <a
                  href={`tel:${settings.phone}`}
                  className="flex items-center gap-2 hover:text-surface transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
                  aria-label={`Call ${settings.phone}`}
                >
                  <Phone size={18} className="shrink-0" />
                  <span>{settings.phone}</span>
                </a>
              </div>
            )}
            {settings.email && (
              <div className="pt-2">
                <a
                  href={`mailto:${settings.email}`}
                  className="flex items-center gap-2 hover:text-surface transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
                  aria-label={`Email ${settings.email}`}
                >
                  <Mail size={18} className="shrink-0" />
                  <span>{settings.email}</span>
                </a>
              </div>
            )}
          </div>
        </div>

        <div>
          <h4 className="text-surface font-medium mb-4 uppercase tracking-wider text-sm">Hours</h4>
          <ul className="space-y-2 text-sm">
            {hours.map((h) => (
              <li key={h.dayOfWeek} className="flex justify-between max-w-xs">
                <span className="capitalize">{h.dayOfWeek.toLowerCase()}</span>
                <span>{h.isClosed ? "Closed" : `${h.openTime} - ${h.closeTime}`}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-12 pt-8 border-t border-secondary text-sm flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
        <div>
          &copy; {new Date().getFullYear()} {settings.businessName || "VIP Nails & Spa"}. All rights reserved.
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <Link
            href="/terms"
            className="text-surface/80 hover:text-surface hover:underline transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
          >
            Terms of Service
          </Link>
          <Link
            href="/privacy"
            className="text-surface/80 hover:text-surface hover:underline transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
          >
            Privacy Policy
          </Link>
          <Link
            href="/accessibility"
            className="text-surface/80 hover:text-surface hover:underline transition-colors focus:outline-none focus:ring-2 focus:ring-surface/50 rounded-sm"
          >
            Accessibility
          </Link>
        </div>
      </div>
    </footer>
  );
}
