import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const primaryLoginPath = path.resolve(__dirname, "../app/admin/login/page.tsx");
const emergencyLoginPath = path.resolve(__dirname, "../app/admin/login/emergency/page.tsx");

test("Primary Login Page (/admin/login) - Structure and Security Constraints", () => {
  const content = fs.readFileSync(primaryLoginPath, "utf-8");

  // 1. Google SSO is the prominent primary action
  assert.ok(
    content.includes("handleGoogleSignIn"),
    "Primary login page must implement Google Sign-In initiation",
  );
  assert.ok(
    content.includes("GOOGLE_OAUTH_INITIATION_URL"),
    "Primary login page must reference the backend Google OAuth initiation URL",
  );
  assert.ok(
    content.includes("aria-label=\"Sign in with Google\""),
    "Primary login page must render accessible Google Sign-In button",
  );

  // 2. Email/password form is NOT rendered on the primary login page
  assert.ok(
    !content.includes("<form"),
    "Primary login page must NOT render an email/password form tag",
  );
  assert.ok(
    !content.includes('type="password"'),
    "Primary login page must NOT render a password input field",
  );
  assert.ok(
    !content.includes("or continue with password"),
    "Primary login page must NOT render the password divider",
  );

  // 3. Discreet link points to /admin/login/emergency
  assert.ok(
    content.includes('href="/admin/login/emergency"'),
    "Primary login page must link to /admin/login/emergency",
  );
  assert.ok(
    content.includes("Emergency password access"),
    "Primary login page must label emergency access link as 'Emergency password access'",
  );

  // 4. Safe error mapping and session check remain intact
  assert.ok(
    content.includes("getSafeLoginErrorMessage"),
    "Primary login page must safely map error query parameters",
  );
  assert.ok(
    content.includes("/api/auth/me"),
    "Primary login page must check existing session status",
  );
});

test("Emergency Password Page (/admin/login/emergency) - Structure and Controls", () => {
  assert.ok(
    fs.existsSync(emergencyLoginPath),
    "Emergency login page file must exist at frontend/app/admin/login/emergency/page.tsx",
  );

  const content = fs.readFileSync(emergencyLoginPath, "utf-8");

  // 1. Labeled clearly as emergency password access
  assert.ok(
    content.includes("Emergency Access"),
    "Emergency page must be labeled with 'Emergency Access'",
  );
  assert.ok(
    content.includes("Emergency administrator sign-in using email and password"),
    "Emergency page must clearly describe its purpose",
  );

  // 2. Preserves password login form calling existing endpoint
  assert.ok(
    content.includes("<form"),
    "Emergency page must render form element",
  );
  assert.ok(
    content.includes('type="password"'),
    "Emergency page must render password input",
  );
  assert.ok(
    content.includes('id="email"'),
    "Emergency page must render email input",
  );
  assert.ok(
    content.includes("/api/auth/login"),
    "Emergency page must post credentials to /api/auth/login",
  );

  // 3. Clear link back to primary Google login
  assert.ok(
    content.includes('href="/admin/login"'),
    "Emergency page must link back to /admin/login",
  );
  assert.ok(
    content.includes("Return to Google Sign-In"),
    "Emergency page must label return link to primary Google Sign-In",
  );

  // 4. Preserves session check and redirect behavior
  assert.ok(
    content.includes("/api/auth/me"),
    "Emergency page must check existing session status",
  );
  assert.ok(
    content.includes("/admin/business-settings"),
    "Emergency page must redirect to /admin/business-settings upon successful login",
  );
});
