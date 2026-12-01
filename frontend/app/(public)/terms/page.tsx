import { Metadata } from "next";
import { TermsContent } from "@/components/legal/TermsContent";

export const metadata: Metadata = {
  title: "Terms of Service | VIP Nails & Spa",
  description:
    "Terms of Service and salon guidelines for VIP Nails & Spa in Metropolis, NY. Learn about our appointment scheduling, service policies, and salon guidelines.",
  alternates: {
    canonical: "https://example.com/terms",
  },
};

export default function TermsOfServicePage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
      <TermsContent showHeader={true} />
    </div>
  );
}

