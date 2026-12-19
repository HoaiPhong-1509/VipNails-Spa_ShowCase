"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { Menu, X } from "lucide-react";
import { fetchApi } from "../../lib/api-client";
import { Button } from "../ui/Button";
import { ActionLink } from "./ActionLink";

type BusinessInfoResponse = { settings: { businessName: string } };

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Services", href: "/services" },
  { label: "Gallery", href: "/gallery" },
  { label: "About", href: "/about" },
  { label: "Reviews", href: "/reviews" },
  { label: "Location", href: "/location" },
  { label: "Contact", href: "/contact" },
];

export function PublicHeader() {
  const [businessName, setBusinessName] = useState("VIP Nails & Spa");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then((res) => {
        if (res?.settings?.businessName) setBusinessName(res.settings.businessName);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMenuOpen]);

  return (
    <header className="sticky top-0 w-full z-50 bg-background/95 backdrop-blur-md border-b border-default/80">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 h-16 sm:h-[70px] flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Logo */}
        <Link
          href="/"
          className="flex items-center h-8 sm:h-11 shrink min-w-0 rounded-md"
          onClick={() => setIsMenuOpen(false)}
        >
          <Image
            src="/logo-ngang.png"
            alt={businessName}
            width={160}
            height={48}
            className="h-full w-auto max-w-full object-contain"
            priority
          />
        </Link>

        {/* Desktop Primary Navigation */}
        <nav
          className="hidden lg:flex items-center gap-1 xl:gap-1.5"
          aria-label="Primary navigation"
        >
          {NAV_LINKS.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`px-3 py-2 rounded-lg text-[13px] uppercase tracking-[0.06em] transition-colors ${
                  isActive
                    ? "text-primary font-bold"
                    : "text-foreground/75 font-medium hover:text-primary hover:bg-surface-subtle"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Header Actions */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <ActionLink
            href="/book"
            variant="brand"
            size="sm"
            className="px-2.5 text-xs sm:min-h-10 sm:px-5 sm:text-sm"
            onClick={() => setIsMenuOpen(false)}
          >
            Book Appointment
          </ActionLink>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="lg:hidden w-10 px-0 min-h-10 text-primary"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            aria-label={isMenuOpen ? "Close Navigation Menu" : "Open Navigation Menu"}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-primary-nav"
          >
            {isMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </Button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {isMenuOpen && (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          className="lg:hidden absolute top-full left-0 right-0 bg-background border-b border-default shadow-md p-4 flex flex-col gap-1 z-40"
        >
          {NAV_LINKS.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center justify-between px-4 py-3 text-sm uppercase tracking-wider rounded-lg transition-colors ${
                  isActive
                    ? "text-primary font-bold"
                    : "text-foreground/80 font-medium hover:bg-surface-subtle"
                }`}
                onClick={() => setIsMenuOpen(false)}
              >
                <span>{link.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
