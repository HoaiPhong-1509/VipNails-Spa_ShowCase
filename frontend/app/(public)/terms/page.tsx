import { Metadata } from "next";
import { TermsContent } from "@/components/legal/TermsContent";

export const metadata: Metadata = {
  title: "Terms of Service | VIP Nails & Spa",
  description:
    "Terms of Service and salon guidelines for VIP Nails & Spa in Metropolis, NY. Learn about our appointment scheduling, service policies, and salon guidelines.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsOfServicePage() {
  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-16 md:py-24">
      <TermsContent showHeader={true} />
    </div>
  );
}

