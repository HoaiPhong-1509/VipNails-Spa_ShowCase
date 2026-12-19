export const revalidate = 60; // Incremental Static Regeneration (revalidate every 60s)
import { Metadata } from "next";
import { fetchApi } from "../../lib/api-client";
import { PublicHeader } from "../../components/public/PublicHeader";
import { PublicFooter } from "../../components/public/PublicFooter";
import { BookingContactWidget } from "../../components/public/BookingContactWidget";
import JsonLd from "../../components/JsonLd";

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

export async function generateMetadata(): Promise<Metadata> {
  let businessName = "VIP Nails & Spa";
  try {
    const data = await fetchApi<BusinessInfoResponse>("/api/public/business", { next: { revalidate: 60 } });
    if (data?.settings?.businessName) {
      businessName = data.settings.businessName;
    }
  } catch {
    // Ignore error
  }

  return {
    title: {
      template: `%s | ${businessName}`,
      default: businessName,
    },
    description: "Premium nail and spa services in a warm, relaxing environment.",
  };
}

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Same cached request as `generateMetadata`; Next dedupes identical fetches.
  let businessPhone: string | null = null;
  try {
    const data = await fetchApi<BusinessInfoResponse>("/api/public/business", {
      next: { revalidate: 60 },
    });
    businessPhone = data?.settings?.phone ?? null;
  } catch {
    // The widget falls back to the confirmed salon phone number.
  }

  return (
    <div className="min-h-screen flex flex-col bg-background font-sans text-foreground overflow-x-clip">
      {/* Skip to main content link for keyboard and screen reader accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2.5 focus:bg-primary focus:text-white focus:font-semibold focus:text-sm focus:shadow-lg focus:rounded-md focus:outline-none focus:ring-2 focus:ring-accent"
      >
        Skip to main content
      </a>

      <JsonLd />
      <PublicHeader />

      {/* Main Content */}
      <main id="main-content" tabIndex={-1} className="flex-grow min-w-0 focus:outline-none">
        {children}
      </main>

      <PublicFooter />
      <BookingContactWidget phone={businessPhone} />
    </div>
  );
}

