import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const kioskModalPath = path.resolve(__dirname, "../components/kiosk/KioskPolicyModal.tsx");
const kioskContentPath = path.resolve(__dirname, "../components/kiosk/CheckinContent.tsx");
const termsContentPath = path.resolve(__dirname, "../components/legal/TermsContent.tsx");
const privacyContentPath = path.resolve(__dirname, "../components/legal/PrivacyContent.tsx");
const termsPagePath = path.resolve(__dirname, "../app/(public)/terms/page.tsx");
const privacyPagePath = path.resolve(__dirname, "../app/(public)/privacy/page.tsx");

test("Kiosk Policy Modal - Component Architecture & Accessibility", () => {
  assert.ok(fs.existsSync(kioskModalPath), "KioskPolicyModal component must exist");
  const modalContent = fs.readFileSync(kioskModalPath, "utf-8");

  // 1. Dialog Semantics & ARIA
  assert.ok(modalContent.includes('role="dialog"'), "Modal must have role='dialog'");
  assert.ok(modalContent.includes('aria-modal="true"'), "Modal must have aria-modal='true'");
  assert.ok(modalContent.includes('aria-labelledby="kiosk-policy-title"'), "Modal must have aria-labelledby matching title ID");
  assert.ok(modalContent.includes('id="kiosk-policy-title"'), "Modal title element must have id='kiosk-policy-title'");

  // 2. Keyboard & Focus Management
  assert.ok(modalContent.includes('"Escape"'), "Modal must handle Escape key to close");
  assert.ok(modalContent.includes('"Tab"'), "Modal must trap Tab / Shift+Tab keyboard focus");
  assert.ok(modalContent.includes("previousActiveElementRef"), "Modal must record and restore focus to trigger element");
  assert.ok(modalContent.includes("document.body.style.overflow"), "Modal must lock body scroll when open and restore when closed");

  // 3. Close Button & Touch Target
  assert.ok(modalContent.includes('aria-label='), "Close button must have descriptive aria-label");
  assert.ok(modalContent.includes("closeButtonRef"), "Close button must have ref for initial autofocus");
  assert.ok(
    modalContent.includes("w-11") || modalContent.includes("w-12") || modalContent.includes("min-h-[44px]"),
    "Close button must provide a large touch target (>= 44px) for iPad touch screen"
  );

  // 4. Scrolling & Layout for iPad
  assert.ok(modalContent.includes("overflow-y-auto"), "Modal body must have independent vertical scroll");
  assert.ok(modalContent.includes("sticky top-0"), "Modal header must be sticky so close button never scrolls off screen");
  assert.ok(modalContent.includes("max-h-"), "Modal must enforce a viewport-relative maximum height");

  // 5. Shared Content Reuse (No Code Duplication & No Iframe)
  assert.ok(modalContent.includes("TermsContent"), "Modal must render shared TermsContent");
  assert.ok(modalContent.includes("PrivacyContent"), "Modal must render shared PrivacyContent");
  assert.ok(!modalContent.includes("<iframe"), "Modal must NOT embed pages using an iframe");
  assert.ok(!modalContent.includes("PublicHeader"), "Modal must NOT render public website header");
  assert.ok(!modalContent.includes("PublicFooter"), "Modal must NOT render public website footer");
});

test("CheckinContent - Modal Trigger Integration & Navigation Retention", () => {
  assert.ok(fs.existsSync(kioskContentPath), "CheckinContent must exist");
  const checkinContent = fs.readFileSync(kioskContentPath, "utf-8");

  // 1. Modal State & Component Integration
  assert.ok(checkinContent.includes("KioskPolicyModal"), "CheckinContent must import KioskPolicyModal");
  assert.ok(checkinContent.includes("policyModalType"), "CheckinContent must maintain policyModalType state");

  // 2. Welcome Screen Modal Triggers
  assert.ok(
    checkinContent.includes("onOpenPolicy('terms')") || checkinContent.includes('onOpenPolicy("terms")'),
    "Welcome screen must open Terms modal"
  );
  assert.ok(
    checkinContent.includes("onOpenPolicy('privacy')") || checkinContent.includes('onOpenPolicy("privacy")'),
    "Welcome screen must open Privacy modal"
  );

  // 3. Check-in Form Modal Triggers
  assert.ok(
    checkinContent.includes("e.preventDefault()"),
    "Policy link clicks must call e.preventDefault() to prevent page navigation away from kiosk"
  );
  assert.ok(
    checkinContent.includes('role="button"'),
    "Policy triggers in kiosk should have role='button' for assistive technology"
  );

  // 4. Form State Preservation
  assert.ok(
    checkinContent.includes("<CheckinForm"),
    "CheckinForm must remain mounted in screen='form' without unmounting on modal open"
  );
  assert.ok(
    !checkinContent.includes("window.location.href = '/terms'") &&
    !checkinContent.includes("window.location.href = '/privacy'"),
    "Must not navigate away to /terms or /privacy via window.location"
  );
});

test("Single Source of Truth - Public Pages & Modal Share Identical Legal Content", () => {
  assert.ok(fs.existsSync(termsContentPath), "TermsContent must exist");
  assert.ok(fs.existsSync(privacyContentPath), "PrivacyContent must exist");
  assert.ok(fs.existsSync(termsPagePath), "Public /terms page must exist");
  assert.ok(fs.existsSync(privacyPagePath), "Public /privacy page must exist");

  const termsPage = fs.readFileSync(termsPagePath, "utf-8");
  const privacyPage = fs.readFileSync(privacyPagePath, "utf-8");
  const termsContent = fs.readFileSync(termsContentPath, "utf-8");
  const privacyContent = fs.readFileSync(privacyContentPath, "utf-8");

  // Public pages import and delegate directly to shared components
  assert.ok(termsPage.includes("TermsContent"), "Public /terms page must import TermsContent");
  assert.ok(privacyPage.includes("PrivacyContent"), "Public /privacy page must import PrivacyContent");

  // Verified salon legal details present in shared components
  assert.ok(termsContent.includes("123 Main Street") && termsContent.includes("Metropolis"), "TermsContent contains verified address");
  assert.ok(termsContent.includes("(555) 010-0199"), "TermsContent contains verified phone");
  assert.ok(termsContent.includes("hello@example.com"), "TermsContent contains verified email");

  assert.ok(privacyContent.includes("123 Main Street") && privacyContent.includes("Metropolis"), "PrivacyContent contains verified address");
  assert.ok(privacyContent.includes("(555) 010-0199"), "PrivacyContent contains verified phone");
  assert.ok(privacyContent.includes("hello@example.com"), "PrivacyContent contains verified email");
  assert.ok(privacyContent.includes("E.164"), "PrivacyContent contains E.164 format disclosure");
  assert.ok(privacyContent.includes("Google Single Sign-On (SSO) Disclosures"), "PrivacyContent contains Google SSO disclosure");
  assert.ok(privacyContent.includes("No mobile information will be shared with third parties"), "PrivacyContent contains 10DLC mobile disclosure");
});
