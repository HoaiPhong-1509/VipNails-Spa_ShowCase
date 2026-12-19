import React from "react";
import Link from "next/link";
import {
  Shield,
  Lock,
  Smartphone,
  Mail,
  Phone,
  MapPin,
  Calendar,
  AlertCircle,
  UserCheck,
  Server,
} from "lucide-react";

export interface PrivacyContentProps {
  showHeader?: boolean;
  onNavigatePolicy?: (policy: "terms" | "privacy") => void;
}

export function PrivacyContent({
  showHeader = true,
  onNavigatePolicy,
}: PrivacyContentProps) {
  const effectiveDate = "October 22, 2026";
  const lastUpdated = "October 22, 2026";

  return (
    <div className="space-y-8">
      {/* Header */}
      {showHeader && (
        <div className="mb-12 md:mb-16 border-b border-default pb-8">
          <div className="inline-flex items-center gap-2 text-accent-hover text-xs sm:text-sm font-semibold tracking-widest uppercase mb-3">
            <Shield size={16} />
            <span>Legal &amp; Privacy Disclosures</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-sans text-primary font-bold mb-4 leading-tight">
            Privacy Policy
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
      )}

      {/* Main Content */}
      <article className="space-y-12 text-muted leading-relaxed">
        {/* Section 1: Introduction */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <span>1. Introduction &amp; Business Identity</span>
          </h2>
          <p>
            Welcome to VIP Nails &amp; Spa (&quot;we,&quot; &quot;us,&quot; or &quot;our&quot;). We operate a local nail salon and spa facility located at:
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
            This Privacy Policy explains how we collect, use, disclose, and protect personal information when you visit our website, schedule nail and spa reservations through our online booking system, or check in via our in-salon customer kiosk.
          </p>
          <p>
            We are committed to handling your personal information with respect and transparency in accordance with applicable United States federal and New York state laws.
          </p>
        </section>

        {/* Section 2: Information We Collect */}
        <section className="space-y-6">
          <h2 className="text-2xl font-sans text-primary font-bold">
            2. Information We Collect
          </h2>
          <p>
            We collect only the categories of personal information necessary to deliver salon appointments, administer customer check-ins, and maintain the security of our platform. We distinguish customer data from salon staff and administrative data.
          </p>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-primary flex items-center gap-2">
              <Calendar size={18} className="text-accent shrink-0" />
              <span>A. Customer Information</span>
            </h3>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Contact Identification:</strong> Full name (first name and last name) and telephone number. Your telephone number is converted to standard format (E.164) and serves as your customer record key. An optional email address may be provided upon request.
              </li>
              <li>
                <strong>Appointment &amp; Service Data:</strong> When booking online, we record the services selected (manicures, pedicures, nail enhancements), scheduled date and time, party size (number of guests), estimated duration, price snapshots, and any appointment notes or nail design preferences you choose to submit.
              </li>
              <li>
                <strong>In-Salon Kiosk Check-In &amp; Loyalty Data:</strong> When checking in at our in-store tablet kiosk using your phone number, our system records your check-in timestamp, salon visit count, and any promotional reward vouchers or reward claim codes unlocked through salon appreciation events.
              </li>
              <li>
                <strong>Appointment Lifecycle Records:</strong> Status transitions associated with your appointment (e.g., Pending, Confirmed, Checked-In, Completed, Cancelled, or No-Show).
              </li>
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-primary flex items-center gap-2">
              <UserCheck size={18} className="text-accent shrink-0" />
              <span>B. Administrator &amp; Staff Information (Internal Only)</span>
            </h3>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Staff Identification:</strong> Email address, administrator role (Super Admin, Admin, Manager), account status (active/locked), and Argon2id password hash for emergency local access.
              </li>
              <li>
                <strong>Google SSO Account Identifier:</strong> If a salon administrator uses Google Single Sign-On, we store their stable Google Subject ID (googleSubjectId / `sub`) to link their authorized profile.
              </li>
              <li>
                <strong>Security Logs &amp; Audit Data:</strong> IP addresses, User-Agent strings, login timestamps, and cryptographic session token hashes (`Session` table) are logged solely to detect unauthorized access attempts and maintain system security.
              </li>
            </ul>
          </div>

          <div className="bg-surface border border-default p-6 rounded-md space-y-3">
            <h3 className="text-base font-semibold text-primary flex items-center gap-2">
              <Lock size={18} className="text-accent shrink-0" />
              <span>C. Information We Do NOT Collect</span>
            </h3>
            <p className="text-sm">
              To protect your privacy and reduce data exposure, our website and online booking system:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-sm">
              <li><strong>Do NOT collect or store payment card numbers, CVVs, or bank account information online through our website.</strong></li>
              <li><strong>Do NOT collect Social Security numbers, driver&apos;s license numbers, or government-issued IDs.</strong></li>
              <li><strong>Do NOT use third-party advertising tracking pixels</strong> (such as Facebook/Meta Pixel, TikTok Pixel, or Google Ads Remarketing tags).</li>
              <li><strong>Do NOT engage in automated credit scoring or biometric profiling.</strong></li>
            </ul>
          </div>
        </section>

        {/* Section 3: How We Use Information */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            3. How We Use Your Information
          </h2>
          <p>We process the personal information we collect for specific, limited operational purposes:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li><strong>Service Delivery:</strong> To schedule, reserve, adjust, and fulfill your nail care and spa appointments.</li>
            <li><strong>Salon Operations:</strong> To manage daily specialist staffing, salon capacity, and walk-in queue management via our in-store kiosk.</li>
            <li><strong>Loyalty &amp; Event Rewards:</strong> To calculate customer visit counts and honor promotional vouchers or rewards redeemed at checkout.</li>
            <li><strong>Customer Service:</strong> To respond to your direct inquiries submitted by phone, email, or in person.</li>
            <li><strong>System Security &amp; Fraud Prevention:</strong> To enforce rate limits, detect brute-force attacks, protect staff authentication, and maintain server reliability.</li>
            <li><strong>Operational &amp; Legal Compliance:</strong> To retain records as reasonably necessary for business operations, resolving disputes, or addressing applicable legal obligations.</li>
          </ul>
        </section>

        {/* Section 4: Google Single Sign-On */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <Lock size={20} className="text-accent shrink-0" />
            <span>4. Google Single Sign-On (SSO) Disclosures</span>
          </h2>
          <p>
            VIP Nails &amp; Spa offers Google Single Sign-On exclusively for <strong>authorized salon administrators and staff</strong> to sign into the administrative dashboard. <strong>Customers booking appointments or checking in are never prompted to sign in with Google.</strong>
          </p>
          <div className="bg-surface border border-default p-5 rounded-md space-y-3 text-sm">
            <p className="font-semibold text-primary">Technical Scope and Google Data Processing:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Requested Scopes:</strong> Our application requests only the standard, non-sensitive OpenID Connect scopes: <code>openid</code>, <code>email</code>, and <code>profile</code>.
              </li>
              <li>
                <strong>Data Received:</strong> When an authorized administrator authenticates with Google, Google returns an ID token containing the user&apos;s Google Subject ID (`sub`), verified email address, name, and profile picture URL.
              </li>
              <li>
                <strong>Data Stored:</strong> We store only the administrator&apos;s email address and stable Google Subject ID (`sub`) to associate the Google identity with a pre-provisioned administrator account. We do not store Google passwords or avatar image binaries in our database.
              </li>
              <li>
                <strong>No Access to Personal Google Content:</strong> Our application does not request, access, read, or process Google Drive files, Gmail messages, Google Contacts, Google Calendar entries, or any unrelated user data.
              </li>
              <li>
                <strong>No Commercial Sharing:</strong> Administrator Google account information is used strictly for authentication and is never shared, sold, or used for commercial or advertising purposes.
              </li>
            </ul>
          </div>
        </section>

        {/* Section 5: Cookies and Technical Storage */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            5. Cookies and Technical Tracking
          </h2>
          <p>
            We adhere to a privacy-first approach to website storage. Our website uses only strictly necessary technical cookies and storage mechanisms required for system security and operational integrity:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-sm">
            <li>
              <code>vip_admin_session</code>: The administrator session uses a cryptographically generated random token stored in an <code>HttpOnly</code> cookie with the <code>SameSite=Lax</code> attribute. The <code>Secure</code> attribute is enforced in production environments. A hash of the token is stored server-side for session verification. It expires automatically after 7 days of inactivity.
            </li>
            <li>
              <code>vip_oauth_state</code>: A short-lived (10-minute), <code>HttpOnly</code> cookie containing a Base64-encoded array of cryptographically generated random state tokens used during the Google OAuth authentication handshake to prevent Cross-Site Request Forgery (CSRF).
            </li>
            <li>
              <code>vip_kiosk_session</code>: A dedicated hardware authentication token used strictly on salon tablet devices for walk-in check-ins.
            </li>
          </ul>
          <p className="text-sm">
            <strong>No Third-Party Advertising Cookies:</strong> We do not deploy marketing cookies, tracking pixels, or cross-site tracking scripts on public pages.
          </p>
        </section>

        {/* Section 6: Third-Party Service Providers */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <Server size={20} className="text-accent shrink-0" />
            <span>6. Third-Party Service Providers &amp; Data Sharing</span>
          </h2>
          <p>
            We do not sell, rent, or trade your personal information. We disclose personal information only to trusted technical infrastructure providers that support our website operations under strict security standards:
          </p>
          <ul className="list-disc pl-5 space-y-2.5">
            <li>
              <strong>Cloudflare (Configured Edge Proxy &amp; DNS):</strong> When domain traffic is routed through Cloudflare, web requests pass through Cloudflare&apos;s edge network for DNS resolution, DDoS mitigation, and SSL/TLS encryption, where Cloudflare may process visitor IP addresses and technical request headers in accordance with its privacy standards.
            </li>
            <li>
              <strong>Hosting &amp; Server Infrastructure:</strong> Our planned architecture runs backend API, Next.js frontend, and PostgreSQL database services within isolated Docker containers on server infrastructure located in the United States.
            </li>
            <li>
              <strong>Backblaze B2 (Offsite Disaster Recovery Storage):</strong> Offsite backups of database dumps and media archives are configured for upload to Backblaze B2 cloud storage with encryption enabled. (Specific bucket access permissions, versioning rules, and lifecycle policies are managed within cloud account settings.)
            </li>
            <li>
              <strong>Google Maps (Embedded Location Map):</strong> Our Location page features an embedded Google Maps iframe to assist customers with driving directions. Interacting with or loading the map connects your browser directly to Google servers; no customer personal booking data is shared with Google Maps, and no server-side Google Maps API key is utilized for mapping.
            </li>
            <li>
              <strong>Legal &amp; Regulatory Disclosures:</strong> We may disclose personal information if required by a valid court order, subpoena, or applicable law, or to protect the safety, property, or legal rights of VIP Nails &amp; Spa, our customers, or the public.
            </li>
          </ul>
        </section>

        {/* Section 7: Future SMS Messaging Program (MANDATORY & CLEARLY LABELED) */}
        <section className="space-y-5 border border-accent/40 bg-surface p-6 sm:p-8 rounded-md shadow-sm">
          <div className="flex items-center gap-2.5 text-accent font-semibold text-lg font-sans">
            <Smartphone size={22} className="shrink-0" />
            <h2>7. Future Automated SMS Messaging Program (Planned Feature)</h2>
          </div>

          <div className="bg-surface-tint/45 border-l-4 border-accent p-4 rounded-r-md text-sm text-primary space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertCircle size={16} className="text-accent shrink-0" />
              <span>Notice of Planned Capability — Feature Not Currently Active</span>
            </p>
            <p className="text-muted text-xs sm:text-sm">
              Please note: Automated SMS text messaging is currently <strong>NOT integrated or active</strong> on our website or kiosk. We do not currently send automated SMS messages, and no customer is currently enrolled. This section discloses the terms of our future messaging program once officially launched.
            </p>
          </div>

          <div className="space-y-4 text-sm">
            <h3 className="font-semibold text-primary text-base">A. Scope of Planned Text Messaging:</h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Appointment &amp; Service Messages:</strong> When launched, customers who schedule an appointment may receive automated text messages for appointment confirmations, scheduling modifications, queue notifications, and appointment reminders.
              </li>
              <li>
                <strong>Re-engagement Reminders:</strong> Occasional service reminders may be sent after a designated period of customer inactivity (e.g., 15 or 30 days following your prior nail service).
              </li>
              <li>
                <strong>Promotional Offers &amp; Time-Limited Vouchers:</strong> With separate, explicit opt-in consent, customers may receive notices of seasonal promotions, birthday vouchers, or holiday discounts.
              </li>
            </ul>

            <h3 className="font-semibold text-primary text-base">B. Service Messages vs. Marketing Consent:</h3>
            <p>
              Providing your phone number for an appointment reservation or walk-in service allows us to contact you regarding that specific service transaction. Marketing messages require distinct, voluntary consent and are never a condition of purchasing any salon service.
            </p>

            <h3 className="font-semibold text-primary text-base">C. Message Frequency &amp; Carrier Rates:</h3>
            <p>
              Message frequency varies based on your appointment bookings and salon activity. Standard message and data rates may apply depending on your mobile carrier plan. VIP Nails &amp; Spa does not impose extra charges for text messages.
            </p>

            <h3 className="font-semibold text-primary text-base">D. Opt-Out, STOP &amp; HELP Disclosures:</h3>
            <p>
              Once the SMS service is live, you may opt out of automated text messages at any time by replying <strong>STOP</strong> to any message received. To receive help or customer support regarding text messaging, reply <strong>HELP</strong> or contact our salon directly at (555) 010-0199. After sending STOP, you will receive a single confirmation message verifying your cancellation.
            </p>

            {/* MANDATORY CARRIER PRIVACY STATEMENT */}
            <div className="bg-background border border-default p-4 rounded-md space-y-2 mt-2">
              <h4 className="font-semibold text-primary text-xs uppercase tracking-wider">
                Carrier &amp; Mobile Information Protection Commitment:
              </h4>
              <p className="text-xs sm:text-sm font-medium text-primary leading-relaxed">
                No mobile information will be shared with third parties or affiliates for marketing or promotional purposes. All the above categories exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties, sold, rented, or traded.
              </p>
              <p className="text-xs text-muted">
                Mobile data will be processed solely by our contracted SMS communications delivery provider for the sole purpose of transmitting your requested messages.
              </p>
            </div>
          </div>
        </section>

        {/* Section 8: Data Retention and Deletion */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            8. Data Retention and Deletion
          </h2>
          <p>
            We retain personal information only for as long as reasonably necessary to fulfill the purposes described in this Privacy Policy:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Customer Profiles &amp; Booking Records:</strong> Maintained to facilitate appointment scheduling, record service history, and administer loyalty visits. We do not provide public or self-service customer accounts. Privacy inquiries, including requests to review or update contact records, may be submitted directly to salon management.
            </li>
            <li>
              <strong>Administrative Sessions:</strong> Active administrator sessions expire automatically after 7 days of inactivity. Expired sessions are automatically invalidated when their expiration time is reached and cannot be used to access protected resources.
            </li>
            <li>
              <strong>Backup Archives:</strong> Automated backups in Backblaze B2 are governed by retention cycles; older completed backup archives become eligible for pruning according to retention rules and safety floor protections, subject to cloud storage bucket lifecycle settings.
            </li>
            <li>
              <strong>Operational Records:</strong> Service transaction records may be retained as reasonably necessary for salon operations, tax and accounting recordkeeping, dispute resolution, or applicable legal obligations.
            </li>
          </ul>
        </section>

        {/* Section 9: Security Measures */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            9. Security Safeguards &amp; Operational Limits
          </h2>
          <p>
            We implement administrative, technical, and physical safeguards designed to protect personal information against unauthorized access, destruction, loss, or alteration:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-sm">
            <li>Enforced HTTPS/TLS encryption for all data in transit between your browser and our servers.</li>
            <li>Server-side session management with cryptographically strong SHA-256 token hashing.</li>
            <li>Password hashing using memory-hard Argon2id algorithms for local staff accounts.</li>
            <li>Database isolation within a private internal Docker container network that is never exposed directly to the public internet.</li>
            <li>Strict rate limiting on authentication routes to mitigate automated brute-force attacks.</li>
          </ul>
          <p className="text-sm">
            <em>Security Disclaimer:</em> While we implement industry-standard safeguards, no method of transmission over the Internet or electronic storage system is 100% secure. We cannot guarantee absolute security against all unforeseen vulnerabilities.
          </p>
        </section>

        {/* Section 10: Your Privacy Rights */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            10. Your Privacy Rights and Choices
          </h2>
          <p>
            We provide you with transparent control over your personal information:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Right to Access &amp; Review:</strong> You may contact our salon to request a summary of the contact details and appointment history associated with your phone number.
            </li>
            <li>
              <strong>Right to Correction:</strong> You may request that our staff correct any inaccurate contact details (such as a misspelled name or updated phone number).
            </li>
            <li>
              <strong>Right to Request Deletion:</strong> You may request deletion of your customer contact record by contacting salon management. Requests are reviewed on a case-by-case basis; certain records (such as appointment history needed for business operations, accounting, dispute resolution, or applicable legal obligations) may be retained where appropriate.
            </li>
            <li>
              <strong>Non-Discrimination:</strong> We will never deny services, charge different prices, or provide a lower quality of salon service because you exercised your privacy rights.
            </li>
          </ul>
          <p>
            Please note that our website does not operate an automated self-service customer portal. To submit an access, correction, or privacy inquiry, please contact our salon by telephone at <strong>(555) 010-0199</strong> or by email at <strong>hello@example.com</strong>. We verify the requester&apos;s identity before processing requests, and all requests remain subject to applicable operational and legal retention exceptions.
          </p>
        </section>

        {/* Section 11: Children's Privacy */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            11. Children&apos;s Privacy
          </h2>
          <p>
            Our website and online booking services are directed to the general public and are not intended for children under the age of 13. We do not knowingly collect personal information online from children under 13 without verifiable parental consent.
          </p>
          <p>
            When minors receive nail salon services at our facility, appointments must be scheduled by a parent or legal guardian. If we learn that personal information of a child under 13 has been collected online without parental verification, we will promptly delete that information from our active database.
          </p>
        </section>

        {/* Section 12: Jurisdiction & International Transfers */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            12. Jurisdiction &amp; Governing Law
          </h2>
          <p>
            VIP Nails &amp; Spa operates exclusively within the State of New York, United States. Our servers and service providers are based in the United States. If you access our website from outside the United States, your information will be transferred to, stored, and processed in the United States under United States federal and New York state law.
          </p>
        </section>

        {/* Section 13: Policy Changes */}
        <section className="space-y-4">
          <h2 className="text-2xl font-sans text-primary font-bold">
            13. Changes to This Privacy Policy
          </h2>
          <p>
            We may update this Privacy Policy from time to time to reflect operational modifications, technical advancements, or regulatory requirements. When revisions occur, we will update the &quot;Last Updated&quot; date at the top of this page.
          </p>
          <p>
            We encourage you to review this page periodically to remain informed about how we protect your personal information.
          </p>
        </section>

        {/* Section 14: Contact Us */}
        <section className="space-y-4 border-t border-default pt-8">
          <h2 className="text-2xl font-sans text-primary font-bold flex items-center gap-2">
            <Mail size={20} className="text-accent shrink-0" />
            <span>14. Contact Us</span>
          </h2>
          <p>
            If you have questions, comments, or requests regarding this Privacy Policy or our data handling practices, please contact us:
          </p>
          <div className="bg-surface border border-default p-6 rounded-md space-y-3 text-sm">
            <p className="font-semibold text-primary text-base">VIP Nails &amp; Spa</p>
            <div className="flex items-start gap-2.5">
              <MapPin size={18} className="text-accent shrink-0 mt-0.5" />
              <span>123 Main Street, Metropolis, NY 10001, USA</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone size={18} className="text-accent shrink-0" />
              <a href="tel:+15550100199" className="hover:text-accent transition-colors">
                (555) 010-0199
              </a>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail size={18} className="text-accent shrink-0" />
              <a href="mailto:hello@example.com" className="hover:text-accent transition-colors">
                hello@example.com
              </a>
            </div>
            <p className="text-xs text-muted pt-2 border-t border-default/60">
              In-person inquiries are welcome during regular salon operating hours. Please visit our{" "}
              {onNavigatePolicy ? (
                <span className="text-accent font-medium">Location &amp; Hours</span>
              ) : (
                <Link href="/location" className="text-accent hover:underline">
                  Location &amp; Hours page
                </Link>
              )}{" "}
              for current salon schedule.
            </p>
          </div>
        </section>
      </article>
    </div>
  );
}
