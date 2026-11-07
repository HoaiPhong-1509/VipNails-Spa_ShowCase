import React from "react";
import Link from "next/link";
import { Shield, AlertCircle, Lock, UserCheck } from "lucide-react";

export interface PrivacyContentProps {
  showHeader?: boolean;
  onNavigatePolicy?: (policy: "terms" | "privacy") => void;
}

export function PrivacyContent({
  showHeader = true,
  onNavigatePolicy,
}: PrivacyContentProps) {
  const effectiveDate = "November 01, 2026";

  return (
    <div className="space-y-8">
      {/* Header */}
      {showHeader && (
        <div className="mb-8 border-b border-default pb-6">
          <div className="inline-flex items-center gap-2 text-accent text-xs sm:text-sm font-semibold tracking-widest uppercase mb-2">
            <Shield size={16} />
            <span>Demonstration Privacy Disclosures</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif text-primary font-bold mb-2 leading-tight">
            Privacy Policy
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-muted">
            <span>
              <strong>Effective Date:</strong> {effectiveDate}
            </span>
            <span>&bull;</span>
            <span>Version: showcase-privacy-v1</span>
          </div>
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
            This document is a demonstration text created specifically for the public portfolio showcase repository. It is <strong>not</strong> an actual operational business privacy policy and does <strong>not</strong> constitute legal advice.
          </p>
        </div>
      </div>

      {/* Main Content Body */}
      <article className="space-y-8 text-muted leading-relaxed text-sm sm:text-base">
        {/* Section 1 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold">
            1. Introduction &amp; Business Identity
          </h2>
          <p>
            Welcome to VIP Nails &amp; Spa (&quot;we,&quot; &quot;us,&quot; or &quot;our&quot;). This Privacy Policy explains how personal information is handled when visiting our portfolio demonstration website, scheduling nail and spa reservations, or checking in via our in-salon kiosk.
          </p>
          <div className="bg-surface border border-default p-4 rounded-xl text-xs sm:text-sm space-y-1">
            <p className="font-semibold text-primary">VIP Nails &amp; Spa (Demonstration)</p>
            <p>123 Main Street</p>
            <p>Metropolis, New York 10001, USA</p>
            <p>Telephone: (555) 010-0199</p>
            <p>Email: legal@example.com</p>
          </div>
          <p>
            For appointment and general salon rules, please refer to our{" "}
            {onNavigatePolicy ? (
              <button
                type="button"
                onClick={() => onNavigatePolicy("terms")}
                className="text-accent hover:underline font-medium focus:outline-none focus:ring-1 focus:ring-accent rounded-sm inline-block"
              >
                Terms of Service
              </button>
            ) : (
              <Link href="/terms" className="text-accent hover:underline font-medium">
                Terms of Service
              </Link>
            )}
            .
          </p>
        </section>

        {/* Section 2 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold flex items-center gap-2">
            <UserCheck size={20} className="text-accent shrink-0" />
            <span>2. Information We Collect</span>
          </h2>
          <p>
            We collect only the categories of personal information necessary to demonstrate salon appointment workflows and administrative operations:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-xs sm:text-sm">
            <li>
              <strong>Contact Information:</strong> Customer name and telephone number (normalized to E.164 format) for booking identification.
            </li>
            <li>
              <strong>Appointment Records:</strong> Selected services, appointment date and time, party size, and price snapshots.
            </li>
            <li>
              <strong>Kiosk Check-In:</strong> Check-in timestamp and demonstration loyalty event progress.
            </li>
            <li>
              <strong>Administrator Data:</strong> Internal email address and role-based permissions (Super Admin, Admin, Manager).
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold flex items-center gap-2">
            <Shield size={20} className="text-accent shrink-0" />
            <span>3. Information We Do NOT Collect</span>
          </h2>
          <p>
            To protect privacy and minimize data collection, this demonstration system:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-xs sm:text-sm">
            <li>Does <strong>NOT</strong> collect or store credit card numbers, payment accounts, or financial data.</li>
            <li>Does <strong>NOT</strong> collect government-issued IDs or Social Security numbers.</li>
            <li>Does <strong>NOT</strong> use third-party advertising tracking pixels.</li>
          </ul>
        </section>

        {/* Section 4 */}
        <section className="space-y-3">
          <h2 className="text-xl sm:text-2xl font-serif text-primary font-bold flex items-center gap-2">
            <Lock size={20} className="text-accent shrink-0" />
            <span>4. Single Sign-On (SSO)</span>
          </h2>
          <p>
            When an administrator authenticates via Google Single Sign-On, the system verifies identity using Google&apos;s OAuth 2.0 service and stores the stable subject identifier to establish an authorized administrative session.
          </p>
        </section>
      </article>
    </div>
  );
}

