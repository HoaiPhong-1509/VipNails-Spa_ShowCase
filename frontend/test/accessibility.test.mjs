import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const publicLayoutPath = path.resolve(__dirname, "../app/(public)/layout.tsx");
const bookingPagePath = path.resolve(__dirname, "../app/(public)/book/page.tsx");
const accessibilityPagePath = path.resolve(__dirname, "../app/(public)/accessibility/page.tsx");
const footerPath = path.resolve(__dirname, "../components/public/PublicFooter.tsx");
const sitemapPath = path.resolve(__dirname, "../app/sitemap.ts");

test("Accessibility - Skip to Main Content Link in PublicLayout", () => {
  assert.ok(fs.existsSync(publicLayoutPath), "PublicLayout file must exist at frontend/app/(public)/layout.tsx");
  const content = fs.readFileSync(publicLayoutPath, "utf-8");

  // 1. Skip link presence and target
  assert.ok(content.includes('href="#main-content"'), "Skip link must have href='#main-content'");
  assert.ok(content.includes("Skip to main content"), "Skip link must contain text 'Skip to main content'");

  // 2. Screen-reader & keyboard focus styles
  assert.ok(content.includes("sr-only"), "Skip link must have 'sr-only' class when inactive");
  assert.ok(content.includes("focus:not-sr-only"), "Skip link must have 'focus:not-sr-only' class when focused");

  // 3. Target main content element
  assert.ok(content.includes('id="main-content"'), "Main element must have id='main-content'");
  assert.ok(content.includes("tabIndex={-1}"), "Main element must have tabIndex={-1} for focus management");
});

test("Accessibility - Booking Form Label & Input Association", () => {
  assert.ok(fs.existsSync(bookingPagePath), "Booking page file must exist at frontend/app/(public)/book/page.tsx");
  const content = fs.readFileSync(bookingPagePath, "utf-8");

  // 1. Customer Name label and input association
  assert.ok(
    content.includes('htmlFor="booking-customer-name"'),
    "Full Name label must have htmlFor='booking-customer-name'",
  );
  assert.ok(
    content.includes('id="booking-customer-name"'),
    "Full Name input must have id='booking-customer-name'",
  );

  // 2. Customer Phone label and input association
  assert.ok(
    content.includes('htmlFor="booking-customer-phone"'),
    "Phone Number label must have htmlFor='booking-customer-phone'",
  );
  assert.ok(
    content.includes('id="booking-customer-phone"'),
    "Phone Number input must have id='booking-customer-phone'",
  );

  // 3. Customer Notes label and input association
  assert.ok(
    content.includes('htmlFor="booking-customer-notes"'),
    "Notes label must have htmlFor='booking-customer-notes'",
  );
  assert.ok(
    content.includes('id="booking-customer-notes"'),
    "Notes textarea must have id='booking-customer-notes'",
  );
});

test("Accessibility Statement Page - Structural Integrity & Metadata", () => {
  assert.ok(
    fs.existsSync(accessibilityPagePath),
    "Accessibility statement page must exist at frontend/app/(public)/accessibility/page.tsx",
  );

  const content = fs.readFileSync(accessibilityPagePath, "utf-8");

  // 1. Metadata and page title
  assert.ok(content.includes("export const metadata: Metadata"), "Page must export Next.js Metadata");
  assert.ok(
    content.includes("Accessibility Statement | VIP Nails & Spa"),
    "Metadata title must be 'Accessibility Statement | VIP Nails & Spa'",
  );
  assert.ok(content.includes("Effective Date:"), "Must display Effective Date");
  assert.ok(content.includes("Last Updated:"), "Must display Last Updated date");
});

test("Accessibility Statement Page - Content Scope & Accurate Disclosures", () => {
  const content = fs.readFileSync(accessibilityPagePath, "utf-8");

  // 1. Clear commitment and WCAG 2.1 AA improvement goals
  assert.ok(content.includes("Our Commitment to Accessibility"), "Must state commitment section");
  assert.ok(content.includes("WCAG") && content.includes("2.1") && content.includes("AA"), "Must reference WCAG 2.1 Level AA recommendations");

  // 2. No over-claiming certification
  assert.ok(
    content.includes("ongoing effort") || content.includes("not claim certified compliance"),
    "Must acknowledge accessibility is an ongoing effort without claiming certified perfection",
  );

  // 3. Documented practical measures
  assert.ok(content.includes("Skip Navigation Link"), "Must document skip navigation link");
  assert.ok(content.includes("Semantic HTML Structure"), "Must document semantic HTML structure");
  assert.ok(content.includes("Labeled Form Controls"), "Must document labeled form controls");

  // 4. Contact details for reporting accessibility issues
  assert.ok(content.includes("hello@example.com"), "Must include official email hello@example.com");
  assert.ok(content.includes("(555) 010-0199"), "Must include official telephone (555) 010-0199");
  assert.ok(content.includes("123 Main Street") && content.includes("Metropolis, NY 10001"), "Must include salon address in Metropolis, NY");
});

test("PublicFooter & Sitemap - Accessibility Integration", () => {
  const footerContent = fs.readFileSync(footerPath, "utf-8");
  assert.ok(footerContent.includes('href="/accessibility"'), "PublicFooter must contain link to /accessibility");
  assert.ok(footerContent.includes("Accessibility"), "PublicFooter link text must be 'Accessibility'");

  const sitemapContent = fs.readFileSync(sitemapPath, "utf-8");
  assert.ok(sitemapContent.includes('"/accessibility"'), "sitemap.ts routes array must include '/accessibility'");
});
