import { Metadata } from "next";
import { ScrollReveal } from "../../../components/public/ScrollReveal";

export const metadata: Metadata = {
  title: "Reviews",
  description: "Client experiences at VIP Nails & Spa.",
  alternates: {
    canonical: "/reviews",
  }
};

export default function ReviewsPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24 overflow-hidden">
      <ScrollReveal className="max-w-2xl mb-16 text-center mx-auto">
        <h1 className="text-4xl md:text-5xl font-sans text-primary mb-6 font-bold">Client Experiences</h1>
      </ScrollReveal>

      <ScrollReveal delay={100} className="flex items-center justify-center min-h-[40vh]">
        <div className="text-center p-12 border border-default rounded-md bg-surface max-w-xl w-full shadow-sm">
          <p className="text-xl text-muted font-medium">
            Client reviews will appear here soon.
          </p>
        </div>
      </ScrollReveal>
    </div>
  );
}
