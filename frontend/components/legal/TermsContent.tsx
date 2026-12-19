import React from "react";
import Link from "next/link";
import { FileText } from "lucide-react";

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
        <div className="mb-12 md:mb-16 border-b border-default pb-8">
          <div className="inline-flex items-center gap-2 text-accent-hover text-xs sm:text-sm font-semibold tracking-widest uppercase mb-3">
            <FileText size={16} />
            <span>Salon Policies &amp; Guidelines</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-sans text-primary font-bold mb-4 leading-tight">
            Terms of Service
          </h1>
          <p className="text-sm text-muted">
            VIP Nails &amp; Spa &bull; Metropolis, New York
          </p>
        </div>
      )}

      {/* Main Content */}
      <article className="space-y-12 text-muted leading-relaxed">
        {/* Section 1: Introduction */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>1. Introduction &amp; Salon Overview</span>
          </h2>
          <p>
            Welcome to VIP Nails &amp; Spa (&quot;we,&quot; &quot;our,&quot; or &quot;us&quot;). These Terms of Service outline the general guidelines and terms for accessing our website (<a href="https://example.com" className="text-accent hover:underline">example.com</a>), scheduling appointments, and visiting our salon located in Metropolis, New York.
          </p>
          <div className="bg-surface border border-default p-5 rounded-md text-sm space-y-1">
            <p className="font-semibold text-primary">VIP Nails &amp; Spa</p>
            <p>123 Main Street</p>
            <p>Metropolis, New York 10001, USA</p>
            <p>
              Telephone:{" "}
              <a href="tel:+15550100199" className="text-accent hover:underline">
                (555) 010-0199
              </a>
            </p>
            <p>
              Email:{" "}
              <a href="mailto:hello@example.com" className="text-accent hover:underline">
                hello@example.com
              </a>
            </p>
          </div>
          <p>
            These Terms apply consistently across all appointment scheduling channels, including requests submitted through our website, walk-in check-ins via our in-salon customer kiosk, and reservations scheduled directly with salon staff. By using our website, requesting an appointment, or checking in at our salon, you acknowledge and agree to these general terms. Please also review our{" "}
            {onNavigatePolicy ? (
              <button
                type="button"
                onClick={() => onNavigatePolicy("privacy")}
                className="text-accent hover:underline font-medium focus:outline-none rounded-sm inline-block"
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

        {/* Section 2: Scope of Services & Hygiene Standards */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>2. Scope of Services &amp; Hygiene Standards</span>
          </h2>
          <p>
            VIP Nails &amp; Spa provides nail care and spa services in Metropolis, New York. Our website serves as an informational platform to showcase our service menu, share salon details, and allow guests to submit appointment requests.
          </p>
          <div className="bg-surface border border-default p-5 rounded-md text-sm space-y-2">
            <p>
              <strong>Hygiene and Safety:</strong> To ensure the health, safety, and well-being of all guests and team members, we maintain rigorous sanitation standards. Where a potential hygiene or safety risk exists—such as open wounds or visible signs of possible infection in the area to be serviced—the salon may, depending on the circumstances, pause, modify, or decline the affected service. These examples are illustrative, not exhaustive. We do not state or determine that a guest has a confirmed medical infection based solely on visible signs, and this provision is applied consistently and subject to applicable law.
            </p>
          </div>
        </section>

        {/* Section 3: Appointment Requests & Scheduling */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>3. Appointment Requests &amp; Scheduling</span>
          </h2>
          <p>
            Guests may submit appointment requests in advance through our online booking tool, schedule directly with our staff by telephone, or check in upon arrival using our in-salon kiosk. Appointment availability depends on salon scheduling and capacity during regular business hours.
          </p>
          <p>
            Online appointment requests are reviewed and confirmed based on salon availability. Submitting an online request does not guarantee immediate slot reservation until reviewed. If you have questions regarding availability, you may also reach out directly by telephone at (555) 010-0199.
          </p>
        </section>

        {/* Section 4: Appointment Changes and Cancellations */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>4. Appointment Changes &amp; Cancellations</span>
          </h2>
          <p>
            If you need to change or cancel a scheduled appointment, please contact our salon directly by phone at{" "}
            <a href="tel:+15550100199" className="text-accent hover:underline font-medium">
              (555) 010-0199
            </a>{" "}
            or in person as early as possible.
          </p>
          <div className="bg-surface border border-default p-5 rounded-md text-sm space-y-2">
            <p>
              <strong>Direct Contact:</strong> The website does not currently provide an automated self-service cancellation or rescheduling tool. All appointment modifications, cancellations, and rescheduling are handled directly with our staff by telephone or in person.
            </p>
            <p>
              <strong>Cancellation Policy:</strong> There is currently no fixed advance cancellation deadline, and we do not currently charge cancellation or no-show fees for missed appointments. Guests are encouraged to notify the salon as early as possible if their plans change.
            </p>
            <p>
              <strong>Modifying Services in an Existing Appointment:</strong> If you wish to modify the services in an existing appointment (such as adding, removing, or changing requested services), you must contact the salon by telephone or arrive in person before the scheduled appointment time (for example, for an appointment scheduled at 3:00 PM, you must contact or arrive before 3:00 PM to request the modification). Requests made at or after the scheduled appointment time may be considered at the salon&apos;s discretion, subject to scheduling and specialist availability. Approval of a modification request is not guaranteed. (This requirement is separate from service concerns or correction requests regarding completed services).
            </p>
          </div>
        </section>

        {/* Section 5: Late Arrivals */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>5. Late Arrivals</span>
          </h2>
          <p>
            If you anticipate arriving late, please notify us as soon as possible. Late arrivals are handled on an individual, case-by-case basis depending on salon schedule and availability. We do not enforce a fixed grace period, mandatory minute threshold, or late penalty.
          </p>
          <p>
            If insufficient time remains to complete the originally scheduled service, the salon may adjust the service, offer to reschedule, or decline the portion of the service that cannot reasonably be completed.
          </p>
        </section>

        {/* Section 6: Service Concerns & Refund Inquiries */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>6. Service Concerns &amp; Refund Inquiries</span>
          </h2>
          <p>
            If you have questions or concerns regarding a service received, please contact salon management promptly by phone at (555) 010-0199 or in person at the salon as soon as possible.
          </p>
          <div className="bg-surface border border-default p-5 rounded-md text-sm space-y-2">
            <p>
              <strong>Assessment &amp; Corrections:</strong> Each request is assessed individually by salon management to understand the concern and explore an appropriate resolution. There is no fixed warranty period, correction window, or guaranteed outcome.
            </p>
            <p>
              <strong>Refund Requests:</strong> Refund requests are reviewed case by case and decided at the salon owner&apos;s discretion, subject to applicable law. Refunds are not automatic or guaranteed. In evaluating any request, the salon may consider the nature of the concern, the service provided, relevant information, and the circumstances. Nothing in these Terms is intended to disregard applicable consumer rights, or to suppress good-faith customer complaints, lawful reviews, or the exercise of legal rights.
            </p>
            <p>
              <strong>Disruptive Conduct:</strong> The salon may take reasonable measures to protect customers, employees, salon property, and normal operations from disruptive or threatening conduct, consistent with applicable law.
            </p>
          </div>
        </section>

        {/* Section 7: Service Pricing & Estimates */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>7. Service Pricing &amp; Estimates</span>
          </h2>
          <p>
            Prices published on our website reflect our standard service menu.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Estimated Totals:</strong> Total amounts shown during online booking are estimates based on the selected services.
            </li>
            <li>
              <strong>No Online Transactions:</strong> Our website does not collect payments or process credit card transactions online.
            </li>
          </ul>
        </section>

        {/* Section 8: Website Use */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>8. Website Use</span>
          </h2>
          <p>
            This website is provided for informational purposes and to facilitate personal appointment scheduling. Users agree to provide accurate information when submitting booking requests or checking in.
          </p>
        </section>

        {/* Section 9: Contact Information */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>9. Contacting Us</span>
          </h2>
          <p>
            For questions regarding these Terms of Service or your appointment requests, please contact us:
          </p>
          <div className="bg-surface border border-default p-5 rounded-md text-sm space-y-2">
            <p className="font-semibold text-primary">VIP Nails &amp; Spa</p>
            <p>123 Main Street, Metropolis, NY 10001, USA</p>
            <p>
              Telephone:{" "}
              <a href="tel:+15550100199" className="text-accent hover:underline">
                (555) 010-0199
              </a>
            </p>
            <p>
              Email:{" "}
              <a href="mailto:hello@example.com" className="text-accent hover:underline">
                hello@example.com
              </a>
            </p>
          </div>
        </section>
      </article>
    </div>
  );
}
