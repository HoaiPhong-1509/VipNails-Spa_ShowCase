import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  FALLBACK_PHONE,
  FALLBACK_PHONE_DISPLAY,
  MESSENGER_URL,
  toTelHref,
} from "../lib/constants/contact.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const widgetPath = path.resolve(
  __dirname,
  "../components/public/BookingContactWidget.tsx",
);
const publicLayoutPath = path.resolve(__dirname, "../app/(public)/layout.tsx");
const rootLayoutPath = path.resolve(__dirname, "../app/layout.tsx");
const adminLayoutPath = path.resolve(__dirname, "../app/admin/layout.tsx");
const messengerAsset = path.resolve(
  __dirname,
  "../public/images/contact/messenger.png",
);
const phoneAsset = path.resolve(
  __dirname,
  "../public/images/contact/phone.png",
);

function read(filePath) {
  return fs.readFileSync(filePath, "utf-8");
}

function count(haystack, needle) {
  return haystack.split(needle).length - 1;
}

test("Phase 1 - Public floating contact widget", async (t) => {
  assert.ok(fs.existsSync(widgetPath), "BookingContactWidget must exist");
  assert.ok(fs.existsSync(publicLayoutPath), "Public layout must exist");

  const widget = read(widgetPath);

  await t.test("1. Messenger URL is exactly the confirmed destination", () => {
    assert.equal(MESSENGER_URL, "https://m.me/example-vip-nails-spa");
    assert.ok(widget.includes("MESSENGER_URL"), "Widget must use the shared constant");
    assert.ok(
      !widget.includes("https://m.me/"),
      "Widget must use the shared constant, not a duplicated URL",
    );
  });

  await t.test("2. Phone normalization handles 10 and 11 digit numbers", () => {
    assert.equal(toTelHref("5550100199"), "+15550100199");
    assert.equal(toTelHref("(555) 010-0199"), "+15550100199");
    assert.equal(toTelHref("555-010-0199"), "+15550100199");
    assert.equal(toTelHref("15550100199"), "+15550100199");
    assert.equal(toTelHref("+1 555 010 0199"), "+15550100199");
  });

  await t.test("3. Null and empty phone values use the confirmed fallback", () => {
    for (const value of [null, undefined, "", "   "]) {
      assert.equal(toTelHref(value), "", "Unusable input must normalize to an empty string");
    }

    assert.equal(toTelHref(null) || FALLBACK_PHONE, "+15550100199");
    assert.equal(toTelHref("") || FALLBACK_PHONE, "+15550100199");
    assert.equal(FALLBACK_PHONE_DISPLAY, "(555) 010-0199");
  });

  await t.test("4. No malformed tel: destination can be rendered", () => {
    for (const value of [null, undefined, "", "not-a-number", "abc"]) {
      const href = toTelHref(value) || FALLBACK_PHONE;
      assert.ok(href.startsWith("+"), "Resolved phone must start with +");
      assert.ok(!/undefined|null|NaN/.test(href), "Resolved phone must never contain invalid markers");
    }

    assert.ok(
      widget.includes("const telHref = toTelHref(phone) || FALLBACK_PHONE;"),
      "Widget must derive the tel value through the helper and fallback",
    );
    assert.ok(
      !/tel:\$\{\s*phone\s*\}/.test(widget),
      "Widget must never interpolate the raw phone into a tel: href",
    );
  });

  await t.test("5. Both supplied PNG assets exist", () => {
    assert.ok(fs.existsSync(messengerAsset), "messenger.png must exist");
    assert.ok(fs.existsSync(phoneAsset), "phone.png must exist");
  });

  await t.test("6. Accessible labels, image dimensions and keyboard focus", () => {
    assert.ok(widget.includes('aria-label="Chat with VIP Nails & Spa on Messenger'));
    assert.ok(widget.includes("aria-label={`Call VIP Nails & Spa at ${phoneDisplay}`}"));
    assert.ok(widget.includes("h-12 w-12"), "Hit area must be 48px");
    assert.ok(widget.includes("width={40}") && widget.includes("height={40}"), "Images must declare dimensions");
    assert.ok(widget.includes('alt=""'), "Decorative images use empty alt; the link carries the label");
    assert.ok(widget.includes("focus-visible:ring-2"), "Visible focus ring is required");
    assert.ok(!widget.includes("focus-visible:outline-none"), "Outline may only be replaced, not removed");
    assert.ok(!widget.includes('"use client"'), "Widget must stay free of client JavaScript");
    assert.ok(!widget.includes("useState") && !widget.includes("useEffect"), "Widget must not use state or effects");
  });

  await t.test("7. Messenger opens safely; phone stays in the same context", () => {
    assert.equal(count(widget, 'target="_blank"'), 1, "Only Messenger may open a new tab");
    assert.ok(widget.includes('rel="noopener noreferrer"'));
    assert.ok(widget.includes("href={`tel:${telHref}`}"), "Phone must use a plain tel: link");
  });

  await t.test("8. Both buttons pulse and respect reduced motion", () => {
    const anchors = widget.split(/<a\b/).slice(1);
    const messengerAnchor = anchors.find((a) => a.includes("href={MESSENGER_URL}"));
    const phoneAnchor = anchors.find((a) => a.includes("href={`tel:${telHref}`}"));

    assert.ok(messengerAnchor, "Messenger anchor must exist");
    assert.ok(phoneAnchor, "Phone anchor must exist");
    assert.equal(count(widget, "animate-ping"), 2, "Exactly two ping halos are allowed");
    assert.equal(count(widget, 'aria-hidden="true"'), 2, "Both halos are decorative");
    assert.equal(count(widget, "pointer-events-none"), 2, "Neither halo may capture taps");
    assert.equal(count(widget, "motion-reduce:hidden"), 2, "Both halos must honour reduced motion");

    const haloClass =
      'className="pointer-events-none absolute inset-0 rounded-full bg-accent/25 animate-ping motion-reduce:hidden"';
    assert.equal(count(widget, haloClass), 2, "Both halos use the same visual style");

    for (const [name, anchor] of [
      ["Messenger", messengerAnchor],
      ["Phone", phoneAnchor],
    ]) {
      assert.equal(count(anchor, "animate-ping"), 1, `${name} must own exactly one halo`);
      assert.ok(
        anchor.indexOf("animate-ping") < anchor.indexOf("<Image"),
        `${name} halo must sit behind the icon`,
      );
      assert.equal(count(anchor, 'aria-hidden="true"'), 1, `${name} halo must be decorative`);
      assert.equal(
        count(anchor, "pointer-events-none"),
        1,
        `${name} halo must not intercept pointer events`,
      );
      assert.equal(
        count(anchor, "motion-reduce:hidden"),
        1,
        `${name} halo must respect reduced motion`,
      );
      assert.equal(
        count(anchor, 'className="relative h-10 w-10 rounded-full object-contain"'),
        1,
        `${name} icon must paint above its halo`,
      );
    }
  });

  await t.test("9. Widget is integrated into the shared public layout", () => {
    const layout = read(publicLayoutPath);
    assert.ok(layout.includes("BookingContactWidget"));
    assert.ok(layout.includes("<BookingContactWidget phone={businessPhone} />"));
    assert.ok(layout.includes("export default async function PublicLayout"));
    assert.ok(!layout.includes('"use client"'), "Public layout must remain a Server Component");
  });

  await t.test("10. Widget is not mounted in root or admin layouts", () => {
    for (const layoutPath of [rootLayoutPath, adminLayoutPath]) {
      assert.ok(fs.existsSync(layoutPath), `${layoutPath} must exist`);
      assert.ok(
        !read(layoutPath).includes("BookingContactWidget"),
        `${layoutPath} must not include the public contact widget`,
      );
    }
  });
});
