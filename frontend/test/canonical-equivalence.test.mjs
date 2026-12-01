import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Stable absolute paths
const tosArchivePath = path.resolve(__dirname, "../../backend/src/policies/archive/tos-2026.10-v2.txt");
const tosV1ArchivePath = path.resolve(__dirname, "../../backend/src/policies/archive/tos-2026.10-v1.txt");
const privacyArchivePath = path.resolve(__dirname, "../../backend/src/policies/archive/privacy-2026.10-v1.txt");
const termsComponentPath = path.resolve(__dirname, "../components/legal/TermsContent.tsx");
const privacyComponentPath = path.resolve(__dirname, "../components/legal/PrivacyContent.tsx");
const frontendConstantsPath = path.resolve(__dirname, "../lib/constants/policies.ts");

/**
 * Normalizes text extracted from React JSX source:
 * - Resolves conditional onNavigatePolicy expressions to standard canonical text
 * - Normalizes <li> elements to markdown bullets (- )
 * - Maps contact icon components (<Phone />, <Mail />) in contact cards to standard labels
 * - Strips JSX comments {/* ... * /}
 * - Replaces inline JSX spacing expressions {" "} / {' '} with spaces
 * - Strips inline formatting tags (strong, em, span, a, Link, code) without introducing spurious whitespace
 * - Replaces block tags with spaces to preserve word boundaries
 * - Decodes HTML entities (&quot;, &amp;, &apos;, &bull;, &nbsp;)
 * - Normalizes structural heading colons present in canonical archive but omitted in JSX h3/span headings
 * - Collapses whitespace into single space and trims
 */
export function normalizeJsxText(raw) {
  return raw
    // 1. Resolve onNavigatePolicy ternary branches to canonical policy link text
    .replace(/\{onNavigatePolicy\s*\?[\s\S]*?:\s*\([\s\S]*?<Link[^>]*>[\s\S]*?Privacy Policy[\s\S]*?<\/Link>[\s\S]*?\)\s*\}/g, "Privacy Policy")
    .replace(/\{onNavigatePolicy\s*\?[\s\S]*?:\s*\([\s\S]*?<Link[^>]*>[\s\S]*?Location &amp; Hours page[\s\S]*?<\/Link>[\s\S]*?\)\s*\}/g, "Location & Hours page")
    // 2. Map list items to bullet markdown
    .replace(/<li[^>]*>/gi, "\n- ")
    // 3. Map contact card icons to standard text labels
    .replace(/<Phone[^>]*\/>\s*(?=<a\s+href="tel:)/g, "Telephone: ")
    .replace(/<Mail[^>]*\/>\s*(?=<a\s+href="mailto:)/g, "Email: ")
    // 4. Strip JSX comments
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    // 5. Replace inline JSX space expressions
    .replace(/\{"\s*"\}/g, " ")
    .replace(/\{'\s*'}/g, " ")
    // 6. Handle canonical archive heading punctuation differences (e.g. h3 span "A. Customer Information" vs canonical "A. Customer Information:")
    .replace(/(<span>[A-D]\.\s+[^<:]+?)(<\/span>)/gi, "$1:$2")
    .replace(/(Notice of Planned Capability — Feature Not Currently Active)(<\/span>)/g, "$1:$2")
    // 7. Normalize space before period in JSX contact email link (Section 10)
    .replace(/hello@example\.com\s+\./g, "hello@example.com.")
    // 8. Strip inline tags without adding space
    .replace(/<\/?(?:strong|em|span|a|Link|code)\b[^>]*>/gi, "")
    // 9. Strip block tags and self-closing tags with space
    .replace(/<[^>]+>/g, " ")
    // 10. Decode HTML entities
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&bull;/g, "•")
    .replace(/&nbsp;/g, " ")
    // 11. Collapse whitespace
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalizes plain canonical text:
 * - Collapses consecutive whitespaces and trims
 */
export function normalizeCanonicalText(raw) {
  return raw
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts sections from React JSX source code between <section> tags
 */
export function extractJsxSections(componentSource) {
  const sections = [];
  const regex = /<section[^>]*>([\s\S]*?)<\/section>/g;
  let match;
  while ((match = regex.exec(componentSource)) !== null) {
    sections.push(normalizeJsxText(match[1]));
  }
  return sections;
}

/**
 * Extracts numbered sections from canonical text file
 */
export function extractCanonicalSections(canonicalSource, sectionCount) {
  const sections = [];
  for (let i = 1; i <= sectionCount; i++) {
    const startPattern = new RegExp(`(?:^|\\n)${i}\\.\\s+`);
    const nextPattern = new RegExp(`(?:^|\\n)${i + 1}\\.\\s+`);
    const startMatch = startPattern.exec(canonicalSource);
    if (!startMatch) continue;

    const startIndex = startMatch.index + (startMatch[0].startsWith("\n") ? 1 : 0);
    let endIndex = canonicalSource.length;

    if (i < sectionCount) {
      const nextMatch = nextPattern.exec(canonicalSource);
      if (nextMatch) {
        endIndex = nextMatch.index;
      }
    }

    const rawSection = canonicalSource.slice(startIndex, endIndex);
    sections.push(normalizeCanonicalText(rawSection));
  }
  return sections;
}

/**
 * Deterministic equivalence validator between React JSX source and Canonical Text
 * Returns { valid: boolean, errors: string[] }
 */
export function validatePolicyEquivalence(componentSource, canonicalSource, expectedCount, policyName) {
  const errors = [];
  const jsxSections = extractJsxSections(componentSource);
  const canonSections = extractCanonicalSections(canonicalSource, expectedCount);

  if (jsxSections.length !== expectedCount) {
    errors.push(`${policyName}: JSX section count mismatch. Expected ${expectedCount}, found ${jsxSections.length}`);
  }

  if (canonSections.length !== expectedCount) {
    errors.push(`${policyName}: Canonical section count mismatch. Expected ${expectedCount}, found ${canonSections.length}`);
  }

  const countToCompare = Math.min(jsxSections.length, canonSections.length);
  for (let i = 0; i < countToCompare; i++) {
    const jsxSec = jsxSections[i];
    const canonSec = canonSections[i];

    if (jsxSec !== canonSec) {
      errors.push(
        `${policyName} Section ${i + 1} content mismatch.\nJSX: "${jsxSec}"\nCanonical: "${canonSec}"`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

// --- TEST SUITES ---

test("Canonical Equivalence — Constants & Version Registry Alignment", () => {
  assert.ok(fs.existsSync(frontendConstantsPath), "Frontend policy constants must exist");
  const constantsContent = fs.readFileSync(frontendConstantsPath, "utf-8");

  assert.ok(constantsContent.includes("CURRENT_TOS_VERSION = 'tos-2026.10-v2'"), "Must define active ToS version");
  assert.ok(constantsContent.includes("CURRENT_PRIVACY_VERSION = 'privacy-2026.10-v1'"), "Must define active Privacy version");
});

test("Canonical Archive Integrity — Historical v1 Preservation & Active Policy Hashes", (t) => {
  if (!fs.existsSync(tosV1ArchivePath) || !fs.existsSync(tosArchivePath) || !fs.existsSync(privacyArchivePath)) {
    t.skip("Canonical policy archives not found (likely running in isolated frontend container)");
    return;
  }

  // 1. Historical v1 archive preservation check
  const v1Bytes = fs.readFileSync(tosV1ArchivePath);
  const v1Hash = crypto.createHash("sha256").update(v1Bytes).digest("hex");
  assert.strictEqual(
    v1Hash,
    "fa386a83b381373a9c52c006adb280867fce4e2cc259f037c6d2c3e94d0fb39c",
    "Historical v1 archive must match verified SHA-256 hash"
  );
  assert.ok(v1Bytes.toString("utf-8").includes("Version: tos-2026.10-v1"), "v1 archive must declare tos-2026.10-v1");

  // 2. Active v2 archive check
  const v2Bytes = fs.readFileSync(tosArchivePath);
  const v2Hash = crypto.createHash("sha256").update(v2Bytes).digest("hex");
  assert.strictEqual(
    v2Hash,
    "cdc2c27f11baea4fe279344bfadc716f191b2e75eba833b5c7701cfd1651f708",
    "Active v2 archive must match verified SHA-256 hash"
  );
  assert.ok(v2Bytes.toString("utf-8").includes("Version: tos-2026.10-v2"), "v2 archive must declare tos-2026.10-v2");

  // 3. Privacy Policy check
  const privacyBytes = fs.readFileSync(privacyArchivePath);
  const privacyHash = crypto.createHash("sha256").update(privacyBytes).digest("hex");
  assert.strictEqual(
    privacyHash,
    "34f042fe3ed4c2781b767ef3a907f0bf4bd3e21cfe683c9e78d28b7ab36fbd20",
    "Privacy Policy archive must match verified SHA-256 hash"
  );
});

test("Canonical Equivalence — Terms of Service: Deterministic Full-Section Verification", (t) => {
  if (!fs.existsSync(tosArchivePath)) {
    t.skip("Canonical ToS archive not found at " + tosArchivePath + " (likely running in isolated frontend container without monorepo backend context)");
    return;
  }
  assert.ok(fs.existsSync(termsComponentPath), "TermsContent component must exist");

  const canonicalText = fs.readFileSync(tosArchivePath, "utf-8");
  const componentSource = fs.readFileSync(termsComponentPath, "utf-8");

  const result = validatePolicyEquivalence(componentSource, canonicalText, 9, "Terms of Service");
  assert.strictEqual(result.valid, true, `Terms equivalence failed:\n${result.errors.join("\n")}`);
});

test("Canonical Equivalence — Privacy Policy: Deterministic Full-Section Verification", (t) => {
  if (!fs.existsSync(privacyArchivePath)) {
    t.skip("Canonical Privacy archive not found at " + privacyArchivePath + " (likely running in isolated frontend container without monorepo backend context)");
    return;
  }
  assert.ok(fs.existsSync(privacyComponentPath), "PrivacyContent component must exist");

  const canonicalText = fs.readFileSync(privacyArchivePath, "utf-8");
  const componentSource = fs.readFileSync(privacyComponentPath, "utf-8");

  const result = validatePolicyEquivalence(componentSource, canonicalText, 14, "Privacy Policy");
  assert.strictEqual(result.valid, true, `Privacy equivalence failed:\n${result.errors.join("\n")}`);
});

test("Mutation Sensitivity — In-Memory Failure Detection on Unauthorized Changes", (t) => {
  if (!fs.existsSync(tosArchivePath) || !fs.existsSync(privacyArchivePath)) {
    t.skip("Canonical policy archives not found (likely running in isolated frontend container without monorepo backend context)");
    return;
  }
  const canonicalText = fs.readFileSync(tosArchivePath, "utf-8");
  const componentSource = fs.readFileSync(termsComponentPath, "utf-8");

  // 1. Verify baseline passes
  const baseline = validatePolicyEquivalence(componentSource, canonicalText, 9, "Terms baseline");
  assert.strictEqual(baseline.valid, true, "Baseline must pass equivalence");

  // 2. Mutation A: Addition of unauthorized fee clause in Section 7
  const mutatedAddition = componentSource.replace(
    "Prices published on our website reflect our standard service menu.",
    "Prices published on our website reflect our standard service menu. A mandatory 20% surcharge is added."
  );
  const resultAddition = validatePolicyEquivalence(mutatedAddition, canonicalText, 9, "Terms addition");
  assert.strictEqual(resultAddition.valid, false, "Addition mutation MUST be detected and fail");
  assert.ok(resultAddition.errors[0].includes("Section 7 content mismatch"), "Must pinpoint Section 7");

  // 3. Mutation B: Deletion of core cancellation policy in Section 4
  const mutatedDeletion = componentSource.replace(
    /<strong>Cancellation Policy:<\/strong>[\s\S]*?missed appointments\./,
    ""
  );
  const resultDeletion = validatePolicyEquivalence(mutatedDeletion, canonicalText, 9, "Terms deletion");
  assert.strictEqual(resultDeletion.valid, false, "Deletion mutation MUST be detected and fail");
  assert.ok(resultDeletion.errors[0].includes("Section 4 content mismatch"), "Must pinpoint Section 4");

  // 4. Mutation C: Wording modification in Section 6 (refund guarantee alteration)
  const mutatedWording = componentSource.replace(
    "There is no fixed warranty period, correction window, or guaranteed outcome.",
    "All services are backed by a 30-day money-back guarantee."
  );
  const resultWording = validatePolicyEquivalence(mutatedWording, canonicalText, 9, "Terms wording");
  assert.strictEqual(resultWording.valid, false, "Wording edit mutation MUST be detected and fail");
  assert.ok(resultWording.errors[0].includes("Section 6 content mismatch"), "Must pinpoint Section 6");

  // 5. Mutation D: Terms section count mismatch (complete section removal)
  const mutatedSectionRemoval = componentSource.replace(
    /<section[^>]*>[\s\S]*?9\. Contacting Us[\s\S]*?<\/section>/,
    ""
  );
  const resultSectionRemoval = validatePolicyEquivalence(mutatedSectionRemoval, canonicalText, 9, "Terms section count");
  assert.strictEqual(resultSectionRemoval.valid, false, "Section removal MUST be detected and fail");
  assert.ok(resultSectionRemoval.errors[0].includes("JSX section count mismatch"), "Must report count mismatch");

  // --- Privacy Policy In-Memory Mutations ---
  const privacyCanonicalText = fs.readFileSync(privacyArchivePath, "utf-8");
  const privacyComponentSource = fs.readFileSync(privacyComponentPath, "utf-8");

  // 6. Mutation E: Unauthorized data collection addition in Privacy Section 2
  const mutatedPrivacyAddition = privacyComponentSource.replace(
    "Full name (first name and last name) and telephone number.",
    "Full name (first name and last name), telephone number, and continuous real-time GPS location tracking."
  );
  const resultPrivacyAddition = validatePolicyEquivalence(mutatedPrivacyAddition, privacyCanonicalText, 14, "Privacy addition");
  assert.strictEqual(resultPrivacyAddition.valid, false, "Privacy addition mutation MUST be detected and fail");
  assert.ok(resultPrivacyAddition.errors[0].includes("Section 2 content mismatch"), "Must pinpoint Section 2");

  // 7. Mutation F: Wording edit in Privacy Section 7 (altering carrier protection commitment)
  const mutatedPrivacyWording = privacyComponentSource.replace(
    "No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.",
    "Mobile information will be routinely shared with third parties and marketing affiliates for promotional campaigns."
  );
  const resultPrivacyWording = validatePolicyEquivalence(mutatedPrivacyWording, privacyCanonicalText, 14, "Privacy wording");
  assert.strictEqual(resultPrivacyWording.valid, false, "Privacy wording edit mutation MUST be detected and fail");
  assert.ok(resultPrivacyWording.errors[0].includes("Section 7 content mismatch"), "Must pinpoint Section 7");

  // 8. Mutation G: Privacy Section count mismatch (complete section removal)
  const mutatedPrivacySectionRemoval = privacyComponentSource.replace(
    /<section[^>]*>[\s\S]*?14\. Contact Us[\s\S]*?<\/section>/,
    ""
  );
  const resultPrivacySectionRemoval = validatePolicyEquivalence(mutatedPrivacySectionRemoval, privacyCanonicalText, 14, "Privacy section count");
  assert.strictEqual(resultPrivacySectionRemoval.valid, false, "Privacy section removal MUST be detected and fail");
  assert.ok(resultPrivacySectionRemoval.errors[0].includes("JSX section count mismatch"), "Must report count mismatch");
});
