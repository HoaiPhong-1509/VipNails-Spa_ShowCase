import { Metadata } from "next";
import Link from "next/link";
import {
  Eye,
  Mail,
  Phone,
  MapPin,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Accessibility Statement | VIP Nails & Spa",
  description:
    "Accessibility Statement for VIP Nails & Spa in Metropolis, NY. Learn about our ongoing efforts to improve digital accessibility for all guests.",
  alternates: {
    canonical: "/accessibility",
  },
};

export default function AccessibilityPage() {
  const effectiveDate = "October 21, 2026";
  const lastUpdated = "October 21, 2026";

  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-16 md:py-24">
      {/* Header */}
      <div className="mb-12 md:mb-16 border-b border-default pb-8">
        <div className="inline-flex items-center gap-2 text-accent-hover text-xs sm:text-sm font-semibold tracking-widest uppercase mb-3">
          <Eye size={16} />
          <span>Digital Inclusion</span>
        </div>
        <h1 className="text-4xl md:text-5xl font-sans text-primary font-bold mb-4 leading-tight">
          Accessibility Statement
        </h1>
        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-muted">
          <span>
            <strong>Effective Date:</strong> {effectiveDate}
          </span>
          <span className="hidden sm:inline">•</span>
          <span>
            <strong>Last Updated:</strong> {lastUpdated}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <article className="space-y-12 text-muted leading-relaxed">
        {/* Section 1: Our Commitment */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>1. Our Commitment to Accessibility</span>
          </h2>
          <p>
            At VIP Nails &amp; Spa, we are committed to facilitating the accessibility and usability of our website for all our visitors, including individuals with disabilities. We believe that everyone should be able to explore our salon services, view our portfolio, and request appointments with ease and dignity.
          </p>
          <p>
            We are actively working to improve the user experience for all our online guests by applying relevant accessibility best practices and guidelines across our digital presence.
          </p>
        </section>

        {/* Section 2: Conformance Goals & Standards */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            2. Accessibility Standards &amp; Ongoing Efforts
          </h2>
          <p>
            To guide our accessibility improvements, our website aims to align with the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA recommendations. These guidelines explain how to make web content more accessible to people with a wide range of disabilities, including visual, auditory, motor, and cognitive limitations.
          </p>
          <p>
            Please note that our digital accessibility journey is an ongoing effort. We do not claim certified compliance or absolute perfection, but we continuously evaluate and refine our platform to enhance accessibility and usability over time.
          </p>
        </section>

        {/* Section 3: Key Measures Taken */}
        <section className="space-y-6">
          <h2 className="text-2xl font-sans text-primary font-bold">
            3. Measures We Implement on Our Website
          </h2>
          <p>
            As part of our commitment to accessible design, we implement the following technical and practical measures across our public web pages:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-surface border border-default p-5 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <CheckCircle2 size={16} className="text-accent shrink-0" />
                <span>Skip Navigation Link</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                A visible keyboard shortcut at the top of our pages allows keyboard and screen reader users to jump directly to the main content area.
              </p>
            </div>

            <div className="bg-surface border border-default p-5 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <CheckCircle2 size={16} className="text-accent shrink-0" />
                <span>Semantic HTML Structure</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Pages use semantic landmark elements (header, main, footer) and logical heading hierarchies to assist assistive technology navigation.
              </p>
            </div>

            <div className="bg-surface border border-default p-5 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <CheckCircle2 size={16} className="text-accent shrink-0" />
                <span>Labeled Form Controls</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Interactive booking inputs are associated with clear text labels to ensure screen reader users understand what information is required.
              </p>
            </div>

            <div className="bg-surface border border-default p-5 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                <CheckCircle2 size={16} className="text-accent shrink-0" />
                <span>Responsive &amp; Zoom Support</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Our layout adapts fluidly across mobile phones, tablets, and desktops, supporting standard browser text resizing without loss of function.
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: Known Limitations & Third-Party Content */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            4. Known Limitations &amp; Third-Party Services
          </h2>
          <p>
            While we strive to ensure that all core pages and appointment flows are as accessible as possible, some third-party integrations (such as embedded Google Maps or social media widgets) are developed by external providers and may present accessibility challenges beyond our direct control.
          </p>
          <p>
            If you experience difficulty interacting with any interactive element, please let us know so we can assist you and explore alternate solutions.
          </p>
        </section>

        {/* Section 5: Feedback & Contact Information */}
        <section className="space-y-4 border-t border-default pt-8">
          <div className="flex items-center gap-2 text-accent-hover font-semibold text-xs sm:text-sm uppercase tracking-wider">
            <HelpCircle size={16} />
            <span>We Welcome Your Feedback</span>
          </div>
          <h2 className="text-2xl font-sans text-primary font-bold">
            5. Need Assistance or Want to Report an Issue?
          </h2>
          <p>
            We welcome your questions, comments, and suggestions about the accessibility of our website. If you encounter any accessibility barriers while browsing or scheduling an appointment, or if you need assistance in an alternative format, our team is glad to help you directly:
          </p>

          <div className="bg-surface border border-default p-6 rounded-md space-y-4 text-sm mt-4">
            <div className="space-y-1">
              <p className="font-semibold text-primary text-base">VIP Nails &amp; Spa</p>
              <div className="flex items-start gap-2.5 text-muted">
                <MapPin size={18} className="text-accent shrink-0 mt-0.5" />
                <span>123 Main Street, Metropolis, NY 10001, USA</span>
              </div>
            </div>

            <div className="pt-2 border-t border-default/60 space-y-2">
              <div className="flex items-center gap-2.5">
                <Phone size={18} className="text-accent shrink-0" />
                <span>Telephone: </span>
                <a
                  href="tel:+15550100199"
                  className="text-primary font-medium hover:text-accent transition-colors"
                >
                  (555) 010-0199
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail size={18} className="text-accent shrink-0" />
                <span>Email: </span>
                <a
                  href="mailto:hello@example.com"
                  className="text-primary font-medium hover:text-accent transition-colors"
                >
                  hello@example.com
                </a>
              </div>
            </div>

            <p className="text-xs text-muted pt-2 border-t border-default/60">
              When contacting us regarding an accessibility concern, please include the specific web page address (URL) and a brief description of the issue encountered so we can address it promptly.
            </p>
          </div>
        </section>

        {/* Quick Links */}
        <section className="pt-4 flex flex-wrap items-center gap-4 text-sm">
          <Link
            href="/privacy"
            className="text-accent-hover hover:underline inline-flex items-center gap-1 font-medium"
          >
            <span>View Privacy Policy</span>
          </Link>
          <span className="text-muted/40">•</span>
          <Link
            href="/contact"
            className="text-accent-hover hover:underline inline-flex items-center gap-1 font-medium"
          >
            <span>Contact Salon</span>
          </Link>
          <span className="text-muted/40">•</span>
          <Link
            href="/book"
            className="text-accent-hover hover:underline inline-flex items-center gap-1 font-medium"
          >
            <span>Book Appointment</span>
          </Link>
        </section>
      </article>
    </div>
  );
}
