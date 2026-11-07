import React from "react";
import Link from "next/link";
import { FileText, AlertCircle } from "lucide-react";

export interface TermsContentProps {
  showHeader?: boolean;
  onNavigatePolicy?: (policy: "terms" | "privacy") => void;
}

export function TermsContent({
  showHeader = true,
  onNavigatePolicy,
}: TermsContentProps) {
  return (
    <div className="space-y-8">
      {/* Header */}
      {showHeader && (
        <div className="mb-8 border-b border-default pb-6">
          <div className="inline-flex items-center gap-2 text-accent text-xs sm:text-sm font-semibold tracking-widest uppercase mb-2">
            <FileText size={16} />
            <span>Demonstration Policies</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif text-primary font-bold mb-2 leading-tight">
            Terms of Service
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            Version: showcase-terms-v1 &bull; Metropolis, New York
          </p>
        </div>
      )}

      {/* Portfolio Disclaimer Alert */}
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-xs sm:text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3">
        <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <p className="font-semibold uppercase tracking-wider text-[11px] mb-1">
            Portfolio Code Example
          </p>
          <p className="leading-relaxed">
            This document is a demonstration text created specifically for the public portfolio showcase repository. It is <strong>not</strong> an actual operational business policy and does <strong>not</strong> constitute legal advice.
          </p>
        </div>
      </div>

      {/* Main Content Body */}
      <article className="space-y-8 text-muted leading-relaxed text-sm sm:text-base">
        {/* Section 1 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            1. Introduction &amp; Salon Overview
          </h2>
          <p>
            Welcome to VIP Nails &amp; Spa (&quot;we,&quot; &quot;our,&quot; or &quot;us&quot;). These Terms of Service outline the general guidelines and terms for accessing our portfolio showcase application, scheduling sample appointments, and visiting our salon.
          </p>
          <div className="bg-surface border border-default p-4 rounded-xl text-xs sm:text-sm space-y-1">
            <p className="font-semibold text-primary">VIP Nails &amp; Spa (Demonstration)</p>
            <p>123 Main Street</p>
            <p>Metropolis, New York 10001, USA</p>
            <p>Telephone: (555) 010-0199</p>
            <p>Email: legal@example.com</p>
          </div>
          <p>
            These Terms apply consistently across all appointment scheduling channels, including requests submitted through our online booking tool, walk-in check-ins via our in-salon customer kiosk, and reservations scheduled with salon staff. By using this service, you acknowledge and agree to these general demonstration terms. Please also review our{" "}
            {onNavigatePolicy ? (
              <button
                type="button"
                onClick={() => onNavigatePolicy("privacy")}
                className="text-accent hover:underline font-medium focus:outline-none focus:ring-1 focus:ring-accent rounded-sm inline-block"
              >
                Privacy Policy
              </button>
            ) : (
              <Link href="/privacy" className="text-accent hover:underline font-medium">
                Privacy Policy
              </Link>
            )}{" "}
            for details on how customer contact information and appointment records are handled.
          </p>
        </section>

        {/* Section 2 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            2. Scope of Services &amp; Hygiene Standards
          </h2>
          <p>
            VIP Nails &amp; Spa provides quality nail care and spa services. We maintain high hygiene standards to ensure the health, safety, and well-being of all guests and team members.
          </p>
        </section>

        {/* Section 3 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            3. Appointment Requests &amp; Scheduling
          </h2>
          <p>
            Guests may submit appointment requests in advance through our online booking tool, schedule directly with our staff by telephone, or check in upon arrival using our in-salon kiosk. Appointment availability depends on salon scheduling and capacity during regular business hours.
          </p>
        </section>

        {/* Section 4 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            4. Cancellations &amp; Modifications
          </h2>
          <p>
            Guests are encouraged to notify the salon as early as possible if their plans change. All appointment modifications are handled directly with our staff.
          </p>
        </section>

        {/* Section 5 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            5. Service Pricing
          </h2>
          <p>
            Prices displayed reflect our standard service menu estimates. This application does not process online payments or credit card transactions.
          </p>
        </section>
      </article>
    </div>
  );
}

