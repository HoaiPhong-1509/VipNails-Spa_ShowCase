import { Metadata } from "next";
import { PrivacyContent } from "@/components/legal/PrivacyContent";

export const metadata: Metadata = {
  title: "Privacy Policy | VIP Nails & Spa",
  description:
    "Privacy Policy for VIP Nails & Spa in Metropolis, NY. Learn how we collect, use, and protect your personal information, appointment records, and salon visit details.",
  alternates: {
    canonical: "https://example.com/privacy",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
      <PrivacyContent showHeader={true} />
    </div>
  );
}

