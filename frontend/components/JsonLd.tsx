import React from "react";

type BusinessInfoResponse = {
  settings: {
    businessName: string;
    phone: string | null;
    email: string | null;
    addressLine1: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    country: string | null;
    websiteUrl: string | null;
  };
  hours: Array<{
    dayOfWeek: string;
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }>;
};

export default async function JsonLd() {
  const backendUrl = process.env.API_URL || "http://backend:3000";
  let data: BusinessInfoResponse | null = null;

  try {
    const res = await fetch(`${backendUrl}/api/public/business`, { next: { revalidate: 60 } });
    if (res.ok) {
      data = await res.json();
    }
  } catch {
    // Silently fail if backend is unreachable
  }

  if (!data || !data.settings) return null;

  const { settings, hours } = data;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NailSalon",
    "name": settings.businessName || "VIP NAILS & SPA",
    "url": settings.websiteUrl || "https://vipnailsshelby.com",
    "telephone": settings.phone || undefined,
    "email": settings.email || undefined,
    "address": {
      "@type": "PostalAddress",
      "streetAddress": settings.addressLine1 || undefined,
      "addressLocality": settings.city || undefined,
      "addressRegion": settings.state || undefined,
      "postalCode": settings.postalCode || undefined,
      "addressCountry": settings.country || "US"
    },
    "openingHoursSpecification": hours
      .filter((h) => !h.isClosed)
      .map((h) => ({
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": h.dayOfWeek.charAt(0).toUpperCase() + h.dayOfWeek.slice(1).toLowerCase(),
        "opens": h.openTime,
        "closes": h.closeTime
      }))
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
