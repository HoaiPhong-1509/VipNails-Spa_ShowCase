import { Metadata } from "next";
import { ArrowRight, MessageSquareQuote } from "lucide-react";
import { ScrollReveal } from "../../../components/public/ScrollReveal";
import { PageHero } from "../../../components/public/PageHero";
import { ActionLink } from "../../../components/public/ActionLink";

export const metadata: Metadata = {
  title: "Reviews",
  description: "Client experiences at VIP Nails & Spa.",
  alternates: {
    canonical: "/reviews",
  },
};

export default function ReviewsPage() {
  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-12 sm:py-16 md:py-20 overflow-hidden">
      <PageHero
        title="Client Experiences"
        align="center"
        className="mb-12"
      />

      <ScrollReveal delay={100} className="flex items-center justify-center py-8 sm:py-12">
        <div className="text-center p-8 sm:p-12 rounded-2xl bg-surface-subtle max-w-xl w-full">
          <div className="w-12 h-12 rounded-xl bg-surface-tint text-primary flex items-center justify-center mx-auto mb-5">
            <MessageSquareQuote size={22} />
          </div>
          <p className="text-lg sm:text-xl text-primary font-semibold mb-2">
            Client reviews will appear here soon.
          </p>
          <p className="text-sm text-muted leading-relaxed mb-7">
            We look forward to welcoming you for manicures, pedicures, and relaxing spa treatments.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <ActionLink href="/book" variant="brand" size="md">
              <span>Book Appointment</span>
              <ArrowRight size={15} />
            </ActionLink>
            <ActionLink href="/services" variant="secondary" size="md">
              View Services
            </ActionLink>
          </div>
        </div>
      </ScrollReveal>
    </div>
  );
}
