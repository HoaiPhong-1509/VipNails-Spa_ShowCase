"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { Menu, X } from "lucide-react";
import { fetchApi } from "../../lib/api-client";

type BusinessInfoResponse = { settings: { businessName: string; }; };

export function PublicHeader() {
  const [businessName, setBusinessName] = useState("VIP Nails & Spa");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const isHome = pathname === "/";

  useEffect(() => {
    fetchApi<BusinessInfoResponse>("/api/public/business")
      .then(res => { if (res?.settings?.businessName) setBusinessName(res.settings.businessName); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isHome) return;

    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isHome]);

  const links = [
    { label: "Home", href: "/" },
    { label: "Services", href: "/services" },
    { label: "Gallery", href: "/gallery" },
    { label: "About", href: "/about" },
    { label: "Reviews", href: "/reviews" },
    { label: "Location", href: "/location" },
    { label: "Contact", href: "/contact" },
  ];

  return (
    <header className={`w-full z-50 transition-all duration-300 ${isHome ? 'fixed top-0 left-0 right-0' : 'sticky top-0'}`}>

      {/* Background Layers */}
      {isHome ? (
        <>
          {/* Subtle dark gradient for top of page to ensure white text and gold logo readability */}
          <div className={`absolute inset-0 bg-gradient-to-b from-black/60 via-black/20 to-transparent pointer-events-none z-0 transition-opacity duration-300 ${scrolled || isMenuOpen ? 'opacity-0' : 'opacity-100'}`} />
          {/* Solid scrolled background */}
          <div
            className={`absolute inset-0 bg-surface border-b border-default shadow-sm pointer-events-none z-0 transition-opacity duration-300 ease-in-out ${scrolled || isMenuOpen ? 'opacity-100' : 'opacity-0'}`}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-surface border-b border-default pointer-events-none z-0" />
      )}

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center h-12" onClick={() => setIsMenuOpen(false)}>
          <Image src="/logo-ngang.png" alt={businessName} width={160} height={48} className="h-full w-auto object-contain" priority />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex gap-8" aria-label="Primary navigation">
          {links.map((link) => {
            const isTop = isHome && !scrolled && !isMenuOpen;
            const isActive = pathname === link.href;
            
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium transition-colors ${
                  isTop
                    ? (isActive ? "text-white" : "text-stone-200 hover:text-white drop-shadow-sm")
                    : (isActive ? "text-accent" : "text-muted hover:text-primary")
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Actions (Desktop + Mobile) */}
        <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
          <Link
            href="/book"
            className="bg-yellow-400 text-black hover:bg-yellow-300 active:scale-[0.98] font-semibold px-3 py-2 sm:px-6 sm:py-3 rounded-md transition-all duration-200 text-xs sm:text-sm whitespace-nowrap shadow-sm hover:shadow-md hover:shadow-yellow-400/20 hover:-translate-y-0.5 focus:outline-none"
          >
            Book Appointment
          </Link>

          <button
            className={`lg:hidden p-2 sm:p-3 -mr-2 sm:mr-0 focus:outline-none rounded-md transition-colors ${
              (isHome && !scrolled && !isMenuOpen) ? "text-white drop-shadow-sm" : "text-primary"
            }`}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-label={isMenuOpen ? "Close Navigation Menu" : "Open Navigation Menu"}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Overlay */}
      {isMenuOpen && (
        <div className="lg:hidden absolute top-20 left-0 right-0 bg-surface border-b border-default shadow-sm p-4 flex flex-col gap-4 z-10">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`block px-4 py-3 text-base font-medium rounded-md ${pathname === link.href ? "bg-secondary/10 text-accent" : "text-primary hover:bg-secondary/10"}`}
              onClick={() => setIsMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
