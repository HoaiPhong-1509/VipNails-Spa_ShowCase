import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const termsPagePath = path.resolve(__dirname, "../app/(public)/terms/page.tsx");
const termsContentPath = path.resolve(__dirname, "../components/legal/TermsContent.tsx");
const footerPath = path.resolve(__dirname, "../components/public/PublicFooter.tsx");
const sitemapPath = path.resolve(__dirname, "../app/sitemap.ts");
const siteOriginPath = path.resolve(__dirname, "../lib/constants/site.ts");
const bookingPagePath = path.resolve(__dirname, "../app/(public)/book/page.tsx");
const kioskContentPath = path.resolve(__dirname, "../components/kiosk/CheckinContent.tsx");

test("Terms of Service - Page Implementation & Disclosures", () => {
  assert.ok(fs.existsSync(termsPagePath), "Terms page must exist at frontend/app/(public)/terms/page.tsx");
  assert.ok(fs.existsSync(termsContentPath), "TermsContent component must exist at frontend/components/legal/TermsContent.tsx");
  const pageContent = fs.readFileSync(termsPagePath, "utf-8");
  const sharedContent = fs.readFileSync(termsContentPath, "utf-8");
  const content = pageContent + "\n" + sharedContent;

  assert.ok(pageContent.includes("TermsContent"), "Terms page must import and render shared TermsContent");

  // 1. Metadata & Canonical URL
  assert.ok(content.includes("title: \"Terms of Service | VIP Nails & Spa\""), "Page title must be set properly");
  assert.ok(pageContent.includes('canonical: "/terms"'), "Canonical must be route-relative for metadataBase resolution");
  assert.ok(
    fs.readFileSync(siteOriginPath, "utf-8").includes('"https://vip-nails-spa-show-case-ywi6.vercel.app"'),
    "Shared site origin must define the showcase Vercel host"
  );

  // 2. Verified contact details
  assert.ok(content.includes("hello@example.com"), "Must include verified email hello@example.com");
  assert.ok(content.includes("(555) 010-0199") || content.includes("+15550100199"), "Must include verified phone number");
  assert.ok(content.includes("123 Main Street") && content.includes("Metropolis"), "Must include verified address");

  // 3. Core policy sections
  assert.ok(content.includes("Scope of Services"), "Must include Scope of Services section");
  assert.ok(content.includes("Appointment Requests &amp; Scheduling") || content.includes("Appointment Requests & Scheduling"), "Must include Appointment Requests section");
  assert.ok(content.includes("Appointment Changes &amp; Cancellations") || content.includes("Appointment Changes & Cancellations"), "Must include Changes & Cancellations section");
  assert.ok(content.includes("Late Arrivals"), "Must include Late Arrivals section");
  assert.ok(content.includes("Service Concerns"), "Must include Service Concerns section");
  assert.ok(content.includes("Service Pricing &amp; Estimates") || content.includes("Service Pricing & Estimates"), "Must include Pricing & Estimates section");
  assert.ok(content.includes("Contacting Us"), "Must include Contact section");

  // 4. Verification that confirmed policies are respected and NO unconfirmed assertions were invented
  assert.ok(content.includes("do not currently charge"), "Must explicitly confirm that cancellation fees are not charged");
  assert.ok(!content.toLowerCase().includes("in-salon payment"), "Must NOT assert unconfirmed in-salon payment rules");
  assert.ok(!content.toLowerCase().includes("salon register"), "Must NOT assert checkout register specifics");
  assert.ok(!content.toLowerCase().includes("arbitration"), "Must NOT include invented arbitration clause");
  assert.ok(!content.toLowerCase().includes("governing law"), "Must NOT include invented governing law clause");
  assert.ok(!content.toLowerCase().includes("no refunds"), "Must NOT invent a rigid 'no refunds' policy");
  assert.ok(!content.toLowerCase().includes("deposit"), "Must NOT invent a deposit policy");
});

test("PublicFooter - Terms Link Integration", () => {
  assert.ok(fs.existsSync(footerPath), "PublicFooter must exist at frontend/components/public/PublicFooter.tsx");
  const content = fs.readFileSync(footerPath, "utf-8");

  assert.ok(content.includes('href="/terms"'), "Footer must link to /terms");
  assert.ok(content.includes("Terms of Service"), "Footer must have 'Terms of Service' text");
  assert.ok(content.includes('href="/privacy"'), "Footer must preserve link to /privacy");
  assert.ok(content.includes('href="/accessibility"'), "Footer must preserve link to /accessibility");
});

test("Sitemap - /terms Route Integration", () => {
  assert.ok(fs.existsSync(sitemapPath), "Sitemap must exist at frontend/app/sitemap.ts");
  const content = fs.readFileSync(sitemapPath, "utf-8");

  assert.ok(content.includes('"/terms"'), "Sitemap routes list must include /terms");
  assert.ok(content.includes('route === "/terms"'), "Sitemap priority must be set for /terms");
});

test("Booking Form - Policy Notice & Mandatory Agreement on Review Step", () => {
  assert.ok(fs.existsSync(bookingPagePath), "Booking page must exist at frontend/app/(public)/book/page.tsx");
  const content = fs.readFileSync(bookingPagePath, "utf-8");

  // Must have links to /terms and /privacy in Step 4
  assert.ok(content.includes('href="/terms"'), "Booking review step must link to /terms");
  assert.ok(content.includes('href="/privacy"'), "Booking review step must link to /privacy");
  assert.ok(content.includes("Terms of Service"), "Booking review step must include 'Terms of Service'");
  assert.ok(content.includes("Privacy Policy"), "Booking review step must include 'Privacy Policy'");

  // Mandatory Terms checkbox
  assert.ok(content.includes('id="booking-terms-checkbox"'), "Must have booking-terms-checkbox");
  assert.ok(content.includes('<Checkbox') || content.includes('type="checkbox"'), "Must have checkbox input for Terms of Service");
  assert.ok(content.includes("React.useState(false)"), "Checkbox must default to unselected");
  assert.ok(content.includes("CURRENT_TOS_VERSION"), "Must include CURRENT_TOS_VERSION");
  assert.ok(content.includes("CURRENT_TOS_EFFECTIVE_DATE"), "Must display CURRENT_TOS_EFFECTIVE_DATE");
  assert.ok(content.includes("acceptedTerms: true"), "Must send acceptedTerms: true on submission");
  assert.ok(content.includes("clientPolicyVersion: CURRENT_TOS_VERSION"), "Must send clientPolicyVersion");
  assert.ok(content.includes("aria-required=\"true\""), "Must have aria-required on checkbox");
});

test("Kiosk Check-in - Policy Links & Mandatory Agreement Integration", () => {
  assert.ok(fs.existsSync(kioskContentPath), "Kiosk content must exist at frontend/components/kiosk/CheckinContent.tsx");
  const content = fs.readFileSync(kioskContentPath, "utf-8");

  assert.ok(content.includes('href="/terms"'), "Kiosk must link to /terms");
  assert.ok(content.includes('href="/privacy"'), "Kiosk must link to /privacy");
  assert.ok(content.includes("Terms of Service"), "Kiosk must mention 'Terms of Service'");
  assert.ok(content.includes("Privacy Policy"), "Kiosk must mention 'Privacy Policy'");

  // Mandatory Terms checkbox
  assert.ok(content.includes('id="kiosk-terms-checkbox"'), "Must have kiosk-terms-checkbox");
  assert.ok(content.includes('<Checkbox') || content.includes('type="checkbox"'), "Must have checkbox input for Terms in kiosk");
  assert.ok(content.includes("useState(false)"), "Kiosk checkbox must default to unselected");
  assert.ok(content.includes("CURRENT_TOS_VERSION"), "Kiosk must include CURRENT_TOS_VERSION");
  assert.ok(content.includes("acceptedTerms: true"), "Must send acceptedTerms: true on kiosk check-in");
  assert.ok(content.includes("clientPolicyVersion: CURRENT_TOS_VERSION"), "Must send clientPolicyVersion on kiosk check-in");
  assert.ok(content.includes("aria-required=\"true\""), "Must have aria-required on kiosk checkbox");
});
