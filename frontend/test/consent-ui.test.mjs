import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const bookingPagePath = path.resolve(__dirname, "../app/(public)/book/page.tsx");
const kioskContentPath = path.resolve(__dirname, "../components/kiosk/CheckinContent.tsx");
const policiesConstPath = path.resolve(__dirname, "../lib/constants/policies.ts");
const arcAlertPath = path.resolve(__dirname, "../components/arc/alert/alert.tsx");
const arcToastPath = path.resolve(__dirname, "../components/arc/toast-stack/toast-stack.tsx");

test("Phase 2B.1 — Frontend Consent UI Verification Suite", async (t) => {
  assert.ok(fs.existsSync(bookingPagePath), "Booking page must exist");
  assert.ok(fs.existsSync(kioskContentPath), "Kiosk CheckinContent component must exist");
  assert.ok(fs.existsSync(policiesConstPath), "Frontend policies constants must exist");

  const bookingContent = fs.readFileSync(bookingPagePath, "utf-8");
  const kioskContent = fs.readFileSync(kioskContentPath, "utf-8").replace(/\r\n/g, "\n");
  const policiesContent = fs.readFileSync(policiesConstPath, "utf-8");

  await t.test("1. Checkboxes default to unselected (opt-in by default is prohibited)", () => {
    // Online Booking
    assert.ok(
      bookingContent.includes("const [acceptedTerms, setAcceptedTerms] = React.useState(false);"),
      "Online booking acceptedTerms state MUST default to false"
    );
    assert.ok(
      !bookingContent.includes("useState(true)"),
      "Online booking must NEVER initialize consent checkbox to true"
    );

    // Kiosk Checkin
    assert.ok(
      kioskContent.includes("const [acceptedTerms, setAcceptedTerms] = useState(false);"),
      "Kiosk walk-in acceptedTerms state MUST default to false"
    );
  });

  await t.test("2. Submission is blocked when Terms are not agreed", () => {
    // Online booking validation
    assert.ok(
      bookingContent.includes("if (!acceptedTerms)"),
      "submitBooking must check !acceptedTerms before proceeding"
    );
    assert.ok(
      bookingContent.includes("setTermsError("),
      "submitBooking must set termsError when checkbox is unchecked"
    );
    assert.ok(
      bookingContent.includes("You must review and agree to the Terms of Service to confirm your appointment."),
      "Must display clear validation message when user attempts to submit without consent"
    );

    // Kiosk walk-in validation
    assert.ok(
      kioskContent.includes("if (!acceptedTerms)"),
      "Kiosk handleSubmit must check !acceptedTerms before proceeding"
    );
    assert.ok(
      kioskContent.includes("setTermsError('You must review and agree to the Terms of Service to check in.')"),
      "Kiosk must set termsError when walk-in checkbox is unchecked"
    );
  });

  await t.test("3. Payloads when agreed strictly include acceptedTerms: true and CURRENT_TOS_VERSION", () => {
    // Online booking payload
    assert.ok(
      bookingContent.includes("acceptedTerms: true"),
      "Online booking payload must explicitly include acceptedTerms: true"
    );
    assert.ok(
      bookingContent.includes("clientPolicyVersion: CURRENT_TOS_VERSION"),
      "Online booking payload must transmit CURRENT_TOS_VERSION"
    );

    // Kiosk walk-in payload
    assert.ok(
      kioskContent.includes("acceptedTerms: true"),
      "Kiosk payload must explicitly include acceptedTerms: true"
    );
    assert.ok(
      kioskContent.includes("clientPolicyVersion: CURRENT_TOS_VERSION"),
      "Kiosk payload must transmit CURRENT_TOS_VERSION"
    );

    // Verified constants
    assert.ok(
      policiesContent.includes("export const CURRENT_TOS_VERSION = 'tos-2026.10-v2';"),
      "CURRENT_TOS_VERSION must match active server registry tos-2026.10-v2"
    );
    assert.ok(
      policiesContent.includes("export const CURRENT_TOS_EFFECTIVE_DATE = 'October 22, 2026';"),
      "CURRENT_TOS_EFFECTIVE_DATE must match verified owner decision October 22, 2026"
    );
  });

  await t.test("4. Backend rejection handling & form retention without data loss", () => {
    // Online booking stays on review step when submission fails
    assert.ok(
      bookingContent.includes("showToast(msg || "),
      "Online booking must display backend error message on failure"
    );

    // Kiosk inline error preservation
    assert.ok(
      kioskContent.includes("error.status === 400 &&"),
      "Kiosk must inspect 400 validation error status"
    );
    assert.ok(
      kioskContent.includes("errorMessage.toLowerCase().includes('terms') || errorMessage.toLowerCase().includes('policy')"),
      "Kiosk must detect terms and policy rejection errors from server"
    );
    assert.ok(
      kioskContent.includes("onFormError(errorMessage)"),
      "Kiosk must report inline error to form without clearing input data"
    );
    assert.ok(
      kioskContent.includes("Review current Terms of Service"),
      "Kiosk must offer link to review current Terms when rejected by server"
    );
  });

  await t.test("5. Legacy online appointment check-in enforcement & success sequencing", () => {
    // Kiosk CheckinForm requires consent checkbox for returning customers as well
    assert.ok(
      kioskContent.includes("isReturningCustomer === true"),
      "Kiosk must support returning customer identification"
    );
    assert.ok(
      kioskContent.includes("id=\"kiosk-terms-checkbox\""),
      "Kiosk terms checkbox must be present in the form layout for both new and returning customers"
    );

    // Verify success state cannot be triggered before backend confirms API response
    const fetchApiIndex = kioskContent.indexOf("fetchApi<{\n        id: string;\n        customerName: string;\n        eventProgress?: EventProgress;\n      }>('/api/kiosk/check-in/walk-in'");
    const successResultIndex = kioskContent.indexOf("type: 'success',\n        customerName: name,");
    const transitionResultIndex = kioskContent.indexOf("transitionTo('result');");

    assert.ok(
      fetchApiIndex !== -1 && successResultIndex !== -1 && transitionResultIndex !== -1,
      "handleFormSubmit must contain fetchApi, success data assignment, and transitionTo('result')"
    );
    assert.ok(
      fetchApiIndex < successResultIndex && successResultIndex < transitionResultIndex,
      "Success data and result screen transition MUST strictly follow await fetchApi completion"
    );

    // Online booking also must not confirm before API response
    const bookingFetchIndex = bookingContent.indexOf("await fetchApi(\"/api/public/appointments\"");
    const bookingSuccessIndex = bookingContent.indexOf("setSuccess(true);");
    assert.ok(
      bookingFetchIndex !== -1 && bookingSuccessIndex !== -1,
      "Booking must call fetchApi and setSuccess"
    );
    assert.ok(
      bookingFetchIndex < bookingSuccessIndex,
      "Online booking setSuccess(true) MUST strictly follow await fetchApi resolution"
    );
  });

  await t.test("6. Privacy notice is strictly distinguished from Terms consent", () => {
    // Both booking and kiosk must distinguish between Terms agreement and Privacy acknowledgement
    assert.ok(
      bookingContent.includes("I have reviewed and agree to the"),
      "Booking specifies agreement to Terms"
    );
    assert.ok(
      bookingContent.includes("and acknowledge the"),
      "Booking specifies acknowledgement for Privacy"
    );
    assert.ok(
      kioskContent.includes("and acknowledge the"),
      "Kiosk specifies acknowledgement for Privacy"
    );
    assert.ok(
      !bookingContent.includes("SMS_COMMUNICATION_OPT_IN"),
      "Must NOT bundle or activate SMS communication opt-in"
    );
    assert.ok(
      !kioskContent.includes("SMS_COMMUNICATION_OPT_IN"),
      "Must NOT bundle or activate SMS communication opt-in in kiosk"
    );
  });

  await t.test("7. Accessibility, labels, and screen reader announcements", () => {
    // Online booking accessibility
    assert.ok(
      bookingContent.includes("htmlFor=\"booking-terms-checkbox\""),
      "Online booking must link label to input via htmlFor"
    );
    assert.ok(
      bookingContent.includes("aria-required=\"true\""),
      "Online booking checkbox must declare aria-required='true'"
    );
    assert.ok(
      bookingContent.includes("aria-invalid={!!termsError}"),
      "Online booking checkbox must dynamically toggle aria-invalid"
    );
    assert.ok(
      bookingContent.includes("aria-describedby={termsError ? \"booking-terms-error\" : undefined}"),
      "Online booking checkbox must announce error via aria-describedby"
    );
    assert.ok(
      bookingContent.includes("id=\"booking-terms-error\"") && bookingContent.includes("<Alert"),
      "Online booking error element must render Alert component"
    );
    const arcAlertContent = fs.readFileSync(arcAlertPath, "utf-8");
    const arcToastContent = fs.readFileSync(arcToastPath, "utf-8");
    assert.ok(
      arcAlertContent.includes('role={tone === "danger" ? "alert" : "status"}') &&
        arcToastContent.includes('role={toast.type === "error" ? "alert" : "status"}'),
      "Alert and ToastStack components must announce errors with role='alert'"
    );

    // Kiosk accessibility
    assert.ok(
      kioskContent.includes("htmlFor=\"kiosk-terms-checkbox\""),
      "Kiosk must link label to input via htmlFor"
    );
    assert.ok(
      kioskContent.includes("aria-required=\"true\""),
      "Kiosk checkbox must declare aria-required='true'"
    );
    assert.ok(
      kioskContent.includes("aria-invalid={!!termsError}"),
      "Kiosk checkbox must dynamically toggle aria-invalid"
    );
    assert.ok(
      kioskContent.includes("aria-describedby={termsError ? \"kiosk-terms-error\" : undefined}"),
      "Kiosk checkbox must announce error via aria-describedby"
    );
    assert.ok(
      kioskContent.includes("id=\"kiosk-terms-error\"") && kioskContent.includes("role=\"alert\""),
      "Kiosk error element must have role='alert'"
    );
    assert.ok(
      kioskContent.includes("w-6 h-6"),
      "Kiosk checkbox must provide large touch target for tablet tap interaction"
    );
  });
});
