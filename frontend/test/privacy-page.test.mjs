import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const privacyPagePath = path.resolve(__dirname, "../app/(public)/privacy/page.tsx");
const privacyContentPath = path.resolve(__dirname, "../components/legal/PrivacyContent.tsx");
const footerPath = path.resolve(__dirname, "../components/public/PublicFooter.tsx");
const sitemapPath = path.resolve(__dirname, "../app/sitemap.ts");

function getPrivacyFullContent() {
  const pageContent = fs.readFileSync(privacyPagePath, "utf-8");
  const sharedContent = fs.readFileSync(privacyContentPath, "utf-8");
  return pageContent + "\n" + sharedContent;
}

test("Privacy Policy Page - Source File & Structural Integrity", () => {
  assert.ok(fs.existsSync(privacyPagePath), "Privacy policy page file must exist at frontend/app/(public)/privacy/page.tsx");
  assert.ok(fs.existsSync(privacyContentPath), "Shared PrivacyContent must exist at frontend/components/legal/PrivacyContent.tsx");

  const pageContent = fs.readFileSync(privacyPagePath, "utf-8");
  assert.ok(pageContent.includes("PrivacyContent"), "Privacy page must import and render PrivacyContent");

  const content = getPrivacyFullContent();

  // 1. Page title and metadata export
  assert.ok(content.includes("export const metadata: Metadata"), "Page must export Next.js Metadata");
  assert.ok(content.includes("Privacy Policy | VIP Nails & Spa"), "Metadata title must be set for VIP Nails & Spa");
  assert.ok(content.includes("Effective Date:"), "Must display Effective Date");
  assert.ok(content.includes("Last Updated:"), "Must display Last Updated date");
});

test("Privacy Policy Page - Verified Customer & Admin Data Practices", () => {
  const content = getPrivacyFullContent();

  // Customer Data
  assert.ok(content.includes("E.164"), "Must document phone number normalization to E.164");
  assert.ok(content.includes("Appointment &amp; Service Data") || content.includes("Appointment & Service Data"), "Must document online booking information");
  assert.ok(content.includes("In-Salon Kiosk Check-In"), "Must document tablet kiosk check-in & visit counting");
  assert.ok(content.includes("reward vouchers"), "Must document reward claims/vouchers");

  // Admin Data (clearly distinguished)
  assert.ok(content.includes("Administrator &amp; Staff Information") || content.includes("Administrator & Staff Information"), "Must clearly separate admin data from customer data");
  assert.ok(content.includes("googleSubjectId"), "Must document Google Subject ID linking");
  assert.ok(content.includes("Argon2id"), "Must document Argon2id password hashing for emergency admin access");
  assert.ok(content.includes("IP addresses"), "Must document IP address and user-agent logging for security audit");

  // What is NOT collected
  assert.ok(content.includes("Do NOT collect or store payment card numbers"), "Must disclose that payment cards are not collected online");
  assert.ok(content.includes("Do NOT collect Social Security numbers"), "Must disclose that SSN/Government IDs are not collected");
  assert.ok(content.includes("Do NOT use third-party advertising tracking pixels"), "Must disclose absence of advertising tracking pixels");
});

test("Privacy Policy Page - Google SSO Disclosures", () => {
  const content = getPrivacyFullContent();

  assert.ok(content.includes("Google Single Sign-On (SSO) Disclosures"), "Must contain dedicated Google SSO section");
  assert.ok(content.includes("authorized salon administrators and staff"), "Must clarify Google SSO is for salon staff/admin only");
  assert.ok(content.includes("Customers booking appointments or checking in are never prompted to sign in with Google"), "Must clarify customers do not sign in with Google");
  assert.ok(content.includes("openid") && content.includes("email") && content.includes("profile"), "Must disclose standard non-sensitive scopes");
  assert.ok(content.includes("Google Drive") && content.includes("Gmail"), "Must clarify no access to personal Google files/Gmail");
});

test("Privacy Policy Page - Mandatory Future SMS Messaging Program Disclosures", () => {
  const content = getPrivacyFullContent();

  // Notice of planned capability
  assert.ok(content.includes("Future Automated SMS Messaging Program (Planned Feature)"), "Must contain dedicated future SMS section header");
  assert.ok(content.includes("NOT integrated or active") || content.includes("not currently active"), "Must conspicuously note feature is not currently active");

  // Program details
  assert.ok(content.includes("Appointment &amp; Service Messages") || content.includes("Appointment & Service Messages"), "Must describe appointment confirmation & reminder text messages");
  assert.ok(content.includes("15 or 30 days"), "Must describe customer re-engagement reminders");
  assert.ok(content.includes("STOP"), "Must provide STOP opt-out instruction");
  assert.ok(content.includes("HELP"), "Must provide HELP instruction");
  assert.ok(content.includes("Standard message and data rates may apply"), "Must include carrier message and data rate disclosure");

  // Carrier Protection Commitment (A2P 10DLC requirement)
  assert.ok(
    content.includes("No mobile information will be shared with third parties or affiliates for marketing or promotional purposes"),
    "Must include mandatory carrier privacy statement on non-sharing of mobile information",
  );
  assert.ok(
    content.includes("All the above categories exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties"),
    "Must explicitly exclude SMS opt-in data from general third-party sharing",
  );
});

test("Privacy Policy Page - Third-Party Services & Technical Storage Disclosures", () => {
  const content = getPrivacyFullContent();

  assert.ok(content.includes("Cloudflare"), "Must document Cloudflare edge proxy and DDoS protection");
  assert.ok(content.includes("Backblaze B2"), "Must document Backblaze B2 offsite backup storage");
  assert.ok(content.includes("Google Maps"), "Must document Google Maps iframe on location page");
  assert.ok(content.includes("vip_admin_session"), "Must document vip_admin_session cookie");
  assert.ok(content.includes("vip_oauth_state"), "Must document vip_oauth_state anti-CSRF cookie");
  assert.ok(content.includes("kiosk_session"), "Must document kiosk_session cookie");
});

test("Privacy Policy Page - Verified Business Contact Information", () => {
  const content = getPrivacyFullContent();

  assert.ok(content.includes("123 Main Street"), "Must include verified street address");
  assert.ok(content.includes("Metropolis, New York 10001"), "Must include verified city, state, zip");
  assert.ok(content.includes("(555) 010-0199"), "Must include verified telephone number");
  assert.ok(content.includes("hello@example.com"), "Must include verified contact email");
});

test("PublicFooter & Sitemap Integration", () => {
  const footerContent = fs.readFileSync(footerPath, "utf-8");
  assert.ok(footerContent.includes('href="/privacy"'), "PublicFooter must contain link to /privacy");
  assert.ok(footerContent.includes("Privacy Policy"), "PublicFooter link text must be 'Privacy Policy'");

  const sitemapContent = fs.readFileSync(sitemapPath, "utf-8");
  assert.ok(sitemapContent.includes('"/privacy"'), "sitemap.ts routes array must include '/privacy'");
});
