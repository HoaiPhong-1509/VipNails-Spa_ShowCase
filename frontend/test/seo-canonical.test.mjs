import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SHOWCASE_SITE_ORIGIN,
  resolveSiteOrigin,
} from "../lib/constants/site.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, "..");

const publicRoutes = [
  { route: "/", source: "app/(public)/page.tsx", canonical: 'new URL("/", SITE_ORIGIN).toString()' },
  { route: "/about", source: "app/(public)/about/page.tsx", canonical: '"/about"' },
  { route: "/services", source: "app/(public)/services/page.tsx", canonical: '"/services"' },
  { route: "/reviews", source: "app/(public)/reviews/page.tsx", canonical: '"/reviews"' },
  { route: "/gallery", source: "app/(public)/gallery/page.tsx", canonical: '"/gallery"' },
  { route: "/location", source: "app/(public)/location/layout.tsx", canonical: '"/location"' },
  { route: "/contact", source: "app/(public)/contact/layout.tsx", canonical: '"/contact"' },
  { route: "/book", source: "app/(public)/book/layout.tsx", canonical: '"/book"' },
  { route: "/terms", source: "app/(public)/terms/page.tsx", canonical: '"/terms"' },
  { route: "/privacy", source: "app/(public)/privacy/page.tsx", canonical: '"/privacy"' },
  { route: "/accessibility", source: "app/(public)/accessibility/page.tsx", canonical: '"/accessibility"' },
];

function read(relativePath) {
  return fs.readFileSync(path.resolve(frontendRoot, relativePath), "utf-8");
}

test("site origin - defaults to the showcase Vercel URL", () => {
  assert.equal(resolveSiteOrigin({ configuredValue: undefined }), SHOWCASE_SITE_ORIGIN);
  assert.equal(resolveSiteOrigin({ configuredValue: "   " }), SHOWCASE_SITE_ORIGIN);
  assert.equal(
    resolveSiteOrigin({ configuredValue: "https://vip-nails-spa-show-case-ywi6.vercel.app/" }),
    SHOWCASE_SITE_ORIGIN
  );
});

test("site origin - accepts valid custom HTTPS non-www origins and local HTTP", () => {
  assert.equal(
    resolveSiteOrigin({ configuredValue: "https://showcase.example.com" }),
    "https://showcase.example.com"
  );
  assert.equal(
    resolveSiteOrigin({ configuredValue: "http://localhost:3000" }),
    "http://localhost:3000"
  );
});

test("site origin - rejects www, external HTTP, and malformed non-origin values", () => {
  const rejected = [
    "https://www.example.com",
    "http://example.com",
    "not-a-url",
    "ftp://example.com",
    "https://user:pass@example.com",
    "https://example.com/path",
    "https://example.com?query=1",
    "https://example.com#hash",
  ];

  for (const configuredValue of rejected) {
    assert.throws(
      () => resolveSiteOrigin({ configuredValue }),
      /\[seo\]/,
      `Expected origin rejection for ${configuredValue}`
    );
  }
});

test("root layout configures metadataBase from the shared site origin", () => {
  const rootLayout = read("app/layout.tsx");
  assert.match(rootLayout, /import \{ SITE_ORIGIN \} from "@\/lib\/constants\/site";/);
  assert.match(rootLayout, /metadataBase:\s*new URL\(SITE_ORIGIN\)/);
});

test("every public route declares exactly one route-relative canonical", () => {
  for (const { route, source, canonical } of publicRoutes) {
    const content = read(source);
    const canonicalOccurrences = content.match(/canonical:/g) ?? [];

    assert.equal(
      canonicalOccurrences.length,
      1,
      `${route} must declare exactly one canonical in ${source}`
    );
    assert.ok(
      content.includes(`canonical: ${canonical}`),
      `${route} must declare canonical ${canonical} in ${source}`
    );

    const canonicalLine = content
      .split(/\r?\n/)
      .find((line) => line.includes("canonical:"));
    assert.ok(!/https?:\/\/www\./i.test(canonicalLine), `${route} canonical must not use www`);
    assert.ok(!/localhost|127\.0\.0\.1/i.test(canonicalLine), `${route} canonical must not use localhost`);
  }
});

test("book layout provides title, description, canonical, and Open Graph metadata", () => {
  const bookLayout = read("app/(public)/book/layout.tsx");
  assert.match(bookLayout, /title:\s*"Book an Appointment"/);
  assert.match(bookLayout, /description:/);
  assert.match(bookLayout, /canonical:\s*"\/book"/);
  assert.match(bookLayout, /openGraph:/);
  assert.match(bookLayout, /url:\s*"\/book"/);

  const bookPage = read("app/(public)/book/page.tsx");
  assert.match(bookPage, /^"use client";/);
});

test("sitemap and robots use the shared origin and no localhost/www fallback", () => {
  const sitemap = read("app/sitemap.ts");
  const robots = read("app/robots.ts");

  assert.match(sitemap, /import \{ SITE_ORIGIN \} from "@\/lib\/constants\/site";/);
  assert.match(sitemap, /route === "" \? SITE_ORIGIN : `\$\{SITE_ORIGIN\}\$\{route\}`/);
  assert.ok(!sitemap.includes("lastModified"), "sitemap must not emit a churning lastModified");
  assert.ok(!sitemap.includes("www."), "sitemap must not reference www");
  assert.ok(!sitemap.includes("localhost"), "sitemap must not reference localhost");

  assert.match(robots, /import \{ SITE_ORIGIN \} from "@\/lib\/constants\/site";/);
  assert.match(robots, /sitemap:\s*`\$\{SITE_ORIGIN\}\/sitemap\.xml`/);
});

const buildAppDir = path.resolve(frontendRoot, ".next/server/app");
const hasRenderedBuild = fs.existsSync(path.join(buildAppDir, "index.html"));

test(
  "rendered HTML exposes one absolute canonical matching the configured origin",
  { skip: !hasRenderedBuild && "No build found; run npm run build first." },
  () => {
    const expectedFiles = [
      { file: "index.html", route: "/" },
      { file: "about.html", route: "/about" },
      { file: "services.html", route: "/services" },
      { file: "reviews.html", route: "/reviews" },
      { file: "gallery.html", route: "/gallery" },
      { file: "location.html", route: "/location" },
      { file: "contact.html", route: "/contact" },
      { file: "book.html", route: "/book" },
      { file: "terms.html", route: "/terms" },
      { file: "privacy.html", route: "/privacy" },
      { file: "accessibility.html", route: "/accessibility" },
    ];

    for (const { file, route } of expectedFiles) {
      const html = fs.readFileSync(path.join(buildAppDir, file), "utf-8");
      const matches = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)];

      assert.equal(matches.length, 1, `${route} must render exactly one canonical`);

      const expected = route === "/" ? SHOWCASE_SITE_ORIGIN : `${SHOWCASE_SITE_ORIGIN}${route}`;
      assert.equal(matches[0][1], expected, `${route} canonical must be absolute and self-referencing`);
      assert.ok(matches[0][1].startsWith("https://"), `${route} canonical must use HTTPS`);
      assert.ok(!/www\./i.test(matches[0][1]), `${route} canonical must not use www`);
      assert.ok(!/localhost|127\.0\.0\.1/i.test(matches[0][1]), `${route} canonical must not use localhost`);
    }
  }
);

test(
  "rendered sitemap and robots use only the showcase origin",
  { skip: !hasRenderedBuild && "No build found; run npm run build first." },
  () => {
    const sitemapBodyPath = path.join(buildAppDir, "sitemap.xml.body");
    const robotsBodyPath = path.join(buildAppDir, "robots.txt.body");

    if (fs.existsSync(sitemapBodyPath)) {
      const sitemap = fs.readFileSync(sitemapBodyPath, "utf-8");
      const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
      const routes = ["/", "/about", "/services", "/reviews", "/gallery", "/location", "/contact", "/book", "/terms", "/privacy", "/accessibility"];

      assert.equal(locs.length, routes.length, "sitemap must contain every public route");
      for (const route of routes) {
        const expected = route === "/" ? SHOWCASE_SITE_ORIGIN : `${SHOWCASE_SITE_ORIGIN}${route}`;
        assert.ok(locs.includes(expected), `sitemap must include ${expected}`);
      }
      assert.ok(
        !locs.some((loc) => /^https?:\/\/www\./i.test(loc)),
        "sitemap URLs must not contain a www host"
      );
      assert.ok(!/localhost|127\.0\.0\.1/i.test(sitemap), "sitemap must not contain localhost");
    }

    if (fs.existsSync(robotsBodyPath)) {
      const robots = fs.readFileSync(robotsBodyPath, "utf-8");
      assert.ok(
        robots.includes(`Sitemap: ${SHOWCASE_SITE_ORIGIN}/sitemap.xml`),
        "robots.txt must reference the showcase sitemap"
      );
      assert.ok(!robots.includes("www."), "robots.txt must not contain www");
      assert.ok(!/localhost|127\.0\.0\.1/i.test(robots), "robots.txt must not contain localhost");
    }
  }
);
