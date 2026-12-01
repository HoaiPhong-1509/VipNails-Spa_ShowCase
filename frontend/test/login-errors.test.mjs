import test from "node:test";
import assert from "node:assert";
import {
  getSafeLoginErrorMessage,
  getSafeLoginErrorDetail,
  LOGIN_ERROR_MESSAGES,
  LOGIN_ERROR_DETAILS,
  DEFAULT_LOGIN_ERROR_MESSAGE,
  DEFAULT_LOGIN_ERROR_DETAIL,
  GOOGLE_OAUTH_INITIATION_URL,
} from "../app/admin/login/login-errors.ts";

test("getSafeLoginErrorMessage - returns null for empty or non-string input", () => {
  assert.strictEqual(getSafeLoginErrorMessage(null), null);
  assert.strictEqual(getSafeLoginErrorMessage(undefined), null);
  assert.strictEqual(getSafeLoginErrorMessage(""), null);
  assert.strictEqual(getSafeLoginErrorMessage("   "), null);
});

test("getSafeLoginErrorDetail - returns null for empty or non-string input", () => {
  assert.strictEqual(getSafeLoginErrorDetail(null), null);
  assert.strictEqual(getSafeLoginErrorDetail(undefined), null);
  assert.strictEqual(getSafeLoginErrorDetail(""), null);
  assert.strictEqual(getSafeLoginErrorDetail("   "), null);
});

test("getSafeLoginErrorMessage - maps all documented backend error codes", () => {
  const documentedCodes = [
    "missing_configuration",
    "access_denied",
    "missing_parameters",
    "invalid_state",
    "unverified_email",
    "unauthorized",
    "identity_conflict",
    "account_disabled",
    "account_locked",
    "auth_failed",
    "session_creation_failed",
  ];

  for (const code of documentedCodes) {
    const message = getSafeLoginErrorMessage(code);
    assert.ok(message, `Message for ${code} should not be empty`);
    assert.strictEqual(message, LOGIN_ERROR_MESSAGES[code]);
    assert.ok(!message.includes("undefined"), "Message should not contain undefined");
    assert.ok(!message.includes("Error:"), "Message should not contain raw stack traces");
  }
});

test("getSafeLoginErrorMessage - trims whitespace from valid codes", () => {
  assert.strictEqual(
    getSafeLoginErrorMessage("  access_denied  "),
    LOGIN_ERROR_MESSAGES.access_denied,
  );
});

test("getSafeLoginErrorMessage - returns generic fallback for unknown error codes", () => {
  assert.strictEqual(
    getSafeLoginErrorMessage("some_unknown_custom_error"),
    DEFAULT_LOGIN_ERROR_MESSAGE,
  );
  assert.strictEqual(
    getSafeLoginErrorMessage("500_internal_error"),
    DEFAULT_LOGIN_ERROR_MESSAGE,
  );
});

test("getSafeLoginErrorMessage - prevents HTML or script injection via query parameter", () => {
  const maliciousInputs = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    "javascript:void(0)",
    "SELECT * FROM AdminUser WHERE id='1'",
  ];

  for (const input of maliciousInputs) {
    const result = getSafeLoginErrorMessage(input);
    assert.strictEqual(result, DEFAULT_LOGIN_ERROR_MESSAGE);
    assert.ok(!result.includes("<"), "Output should never contain HTML brackets");
    assert.ok(!result.includes("script"), "Output should never reflect script tags");
  }
});

test("GOOGLE_OAUTH_INITIATION_URL points to the backend OAuth initiation endpoint", () => {
  assert.strictEqual(GOOGLE_OAUTH_INITIATION_URL, "/api/auth/google");
});

test("getSafeLoginErrorDetail - maps all documented codes with title, description, and suggestion", () => {
  const documentedCodes = [
    "missing_configuration",
    "access_denied",
    "missing_parameters",
    "invalid_state",
    "unverified_email",
    "unauthorized",
    "identity_conflict",
    "account_disabled",
    "account_locked",
    "auth_failed",
    "session_creation_failed",
    "invalid_token",
  ];

  for (const code of documentedCodes) {
    const detail = getSafeLoginErrorDetail(code);
    assert.ok(detail, `Detail for ${code} should not be null`);
    assert.ok(detail.title && detail.title.length > 0, `Title for ${code} must not be empty`);
    assert.ok(detail.description && detail.description.length > 0, `Description for ${code} must not be empty`);
    assert.strictEqual(detail.title, LOGIN_ERROR_DETAILS[code].title);
    assert.strictEqual(detail.description, LOGIN_ERROR_DETAILS[code].description);
  }
});

test("getSafeLoginErrorDetail - returns fallback detail for unknown code", () => {
  const detail = getSafeLoginErrorDetail("unknown_error_code");
  assert.strictEqual(detail.title, DEFAULT_LOGIN_ERROR_DETAIL.title);
  assert.strictEqual(detail.description, DEFAULT_LOGIN_ERROR_DETAIL.description);
});

test("getSafeLoginErrorDetail - admin intervention errors do not misleadingly suggest immediate retry", () => {
  const interventionCodes = [
    "unauthorized",
    "account_disabled",
    "account_locked",
    "identity_conflict",
  ];

  for (const code of interventionCodes) {
    const detail = getSafeLoginErrorDetail(code);
    assert.strictEqual(
      detail.actionType,
      "owner",
      `Error ${code} should require owner/admin intervention, not immediate retry`,
    );
  }
});

test("getSafeLoginErrorDetail - emergency access recommended when OAuth is unconfigured or failed", () => {
  assert.strictEqual(getSafeLoginErrorDetail("missing_configuration").actionType, "emergency");
  assert.strictEqual(getSafeLoginErrorDetail("auth_failed").actionType, "emergency");
});
