/**
 * Design token guards — Direction B (unified yellow / black).
 *
 * These tests do not render anything. They assert three properties that are
 * easy to break silently and that TypeScript, ESLint and the build cannot see:
 *
 *   1. The palette has exactly one source of truth (`app/arc-tokens.css`).
 *   2. The Arc foundation cannot leak into application styles.
 *   3. Every semantic pairing the app relies on keeps its contrast contract,
 *      most importantly: the brand yellow never carries white text.
 */
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const frontendRoot = path.resolve(__dirname, "..");
const arcTokensPath = path.join(frontendRoot, "app", "arc-tokens.css");
const globalsCssPath = path.join(frontendRoot, "app", "globals.css");

const readFile = (target) => fs.readFileSync(target, "utf-8");

/** Collects every `--custom-property: value;` declaration (first wins). */
function parseCustomProperties(css) {
  const properties = new Map();
  const pattern = /(--[a-z0-9-]+)\s*:\s*([^;{}]+);/gi;
  let match;
  while ((match = pattern.exec(css)) !== null) {
    if (!properties.has(match[1])) {
      properties.set(match[1], match[2].trim());
    }
  }
  return properties;
}

/** Follows `var(--x)` chains until a literal value is reached. */
function resolveProperty(properties, name) {
  let value = properties.get(name);
  for (let depth = 0; depth < 10; depth += 1) {
    if (typeof value !== "string") return undefined;
    const reference = value.match(/^var\(\s*(--[a-z0-9-]+)\s*\)$/i);
    if (!reference) return value;
    value = properties.get(reference[1]);
  }
  return undefined;
}

function hexToRgb(hex) {
  const value = hex.trim().replace("#", "");
  assert.match(value, /^[0-9a-f]{6}$/i, `Expected a 6-digit hex colour, received "${hex}"`);
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(foreground, background) {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

function listSourceFiles(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(target);
    return /\.(tsx?|mts)$/.test(entry.name) ? [target] : [];
  });
}

/** Splits a class list into { state, utility } pairs so hover/active variants
 *  are compared only against each other, never against the base state. */
function splitVariants(classString) {
  return classString
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const separator = token.lastIndexOf(":");
      const bracket = token.indexOf("[");
      const hasVariant = separator !== -1 && !(bracket !== -1 && separator > bracket);
      const utility = hasVariant ? token.slice(separator + 1) : token;
      return {
        state: hasVariant ? token.slice(0, separator) : "",
        utility: utility.replace(/\/[0-9.]+$/, ""),
      };
    });
}

const sourceFiles = [
  ...listSourceFiles(path.join(frontendRoot, "app")),
  ...listSourceFiles(path.join(frontendRoot, "components")),
  ...listSourceFiles(path.join(frontendRoot, "lib")),
];

test("Design tokens - approved Direction B palette lives only in arc-tokens.css", () => {
  assert.ok(fs.existsSync(arcTokensPath), "app/arc-tokens.css must exist");

  const properties = parseCustomProperties(readFile(arcTokensPath));
  const expected = {
    "--arc-yellow": "#FEC40B",
    "--arc-yellow-hover": "#FFD24A",
    "--arc-yellow-tint": "#FFF7D6",
    "--arc-black": "#111111",
    "--arc-white": "#FFFFFF",
    "--arc-gray-50": "#F3F4F6",
    "--arc-gray-200": "#E5E7EB",
    "--arc-gray-500": "#6B7280",
    "--arc-gray-600": "#4B5563",
    "--arc-green-700": "#15803D",
    "--arc-red-600": "#DC2626",
    "--arc-amber-700": "#B45309",
    "--arc-focus-ring-width": "2px",
  };

  for (const [name, value] of Object.entries(expected)) {
    assert.strictEqual(
      properties.get(name),
      value,
      `${name} must be ${value} in app/arc-tokens.css (found: ${properties.get(name)})`,
    );
  }

  // Brand yellow must never be duplicated as a raw hex inside application code.
  const brandHexes = ["FEC40B", "FFD24A", "FFF7D6"];
  for (const file of sourceFiles) {
    const content = readFile(file);
    for (const hex of brandHexes) {
      assert.ok(
        !new RegExp(`#${hex}`, "i").test(content),
        `${path.relative(frontendRoot, file)} hardcodes the brand yellow #${hex}; use bg-brand / bg-book / text-on-book instead`,
      );
    }
  }
});

test("Design tokens - Arc foundation is isolated from Tailwind", () => {
  const css = readFile(arcTokensPath);
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");

  assert.ok(
    withoutComments.includes("@layer arc-foundation {"),
    "the foundation must be wrapped in @layer arc-foundation",
  );
  assert.ok(
    !withoutComments.includes("!important"),
    "the foundation must not use !important",
  );
  assert.ok(
    !/\[data-theme/.test(css),
    "the foundation must not ship theme selectors (no dark-theme overrides in Phase 1)",
  );

  // No Tailwind theme names may be redefined, or typography/spacing would drift.
  const reservedPrefixes = ["--text-", "--font-", "--color-", "--spacing-", "--radius-", "--shadow-"];
  for (const name of parseCustomProperties(withoutComments).keys()) {
    for (const prefix of reservedPrefixes) {
      assert.ok(
        !name.startsWith(prefix),
        `the foundation must not redefine ${prefix}* (found ${name}); it may only declare --arc-* primitives`,
      );
    }
  }

  // The only selector allowed is :root — no element, class or attribute selectors.
  const body = withoutComments.slice(
    withoutComments.indexOf("{") + 1,
    withoutComments.lastIndexOf("}"),
  );
  const selectors = body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("--") && !line.startsWith("/*") && line !== "}" && line !== ":root {");

  assert.deepStrictEqual(selectors, [], `unexpected selectors in the foundation: ${selectors.join(" | ")}`);
});

test("Design tokens - globals.css maps semantic roles onto the foundation", () => {
  const css = readFile(globalsCssPath);
  const arcProperties = parseCustomProperties(readFile(arcTokensPath));
  const globalsProperties = parseCustomProperties(css);
  const all = new Map([...arcProperties, ...globalsProperties]);

  // Layer order must place the foundation underneath Tailwind and keep the
  // keyboard focus layer above utilities.
  const orderStatement = css.match(/@layer\s+([^;{]+);/);
  const tailwindImport = css.indexOf('@import "tailwindcss"');
  assert.ok(orderStatement, "globals.css must declare the cascade order before the Tailwind import");
  assert.ok(tailwindImport !== -1, 'globals.css must import "tailwindcss"');
  assert.ok(
    orderStatement.index < tailwindImport,
    "the cascade order must be declared before the Tailwind import",
  );

  const layers = orderStatement[1].split(",").map((name) => name.trim());
  assert.ok(
    layers.indexOf("arc-foundation") < layers.indexOf("theme"),
    "arc-foundation must sit underneath Tailwind's theme layer",
  );
  assert.ok(
    layers.indexOf("app-focus") > layers.indexOf("utilities"),
    "app-focus must sit above utilities so focus:outline-none cannot hide keyboard focus",
  );
  assert.ok(
    css.includes('@import "./arc-tokens.css"'),
    "globals.css must import the Arc foundation tokens",
  );

  const mappings = {
    "--color-background": "--arc-white",
    "--color-surface": "--arc-white",
    "--color-surface-subtle": "--arc-gray-50",
    "--color-surface-tint": "--arc-yellow-tint",
    "--color-primary": "--arc-black",
    "--color-secondary": "--arc-gray-500",
    "--color-brand": "--arc-yellow",
    "--color-on-brand": "--arc-black",
    "--color-book": "--arc-yellow",
    "--color-book-hover": "--arc-yellow-hover",
    "--color-on-book": "--arc-black",
    "--color-accent": "--arc-amber-700",
    "--color-foreground": "--arc-black",
    "--color-muted": "--arc-gray-600",
    "--color-subtle": "--arc-gray-500",
    "--color-default": "--arc-gray-200",
    "--color-border-strong": "--arc-gray-500",
    "--color-success": "--arc-green-700",
    "--color-warning": "--arc-amber-700",
    "--color-error": "--arc-red-600",
    "--color-focus": "--arc-focus-ring-color",
  };

  const themeBlock = css.slice(css.indexOf("@theme"), css.indexOf("@layer app-focus"));
  for (const [token, primitive] of Object.entries(mappings)) {
    assert.ok(
      themeBlock.includes(`${token}: var(${primitive});`),
      `${token} must map to var(${primitive}) so the palette has a single source of truth`,
    );
    assert.strictEqual(
      resolveProperty(all, token),
      resolveProperty(all, primitive),
      `${token} must resolve to the ${primitive} value`,
    );
  }

  // `primary` is the ink role: ~150 text-primary / bg-primary call sites depend
  // on it. Pointing it at the brand yellow would render them at 1.6:1.
  const primary = resolveProperty(all, "--color-primary");
  assert.strictEqual(primary, "#111111", "--color-primary must stay the ink role (#111111)");
  assert.notStrictEqual(
    resolveProperty(all, "--color-book"),
    primary,
    "--color-book must be the brand yellow, not the ink role",
  );
});

test("Design tokens - semantic contrast contract holds", () => {
  const properties = new Map([
    ...parseCustomProperties(readFile(arcTokensPath)),
    ...parseCustomProperties(readFile(globalsCssPath)),
  ]);
  const color = (token) => {
    const value = resolveProperty(properties, token);
    assert.match(String(value), /^#[0-9a-f]{6}$/i, `${token} must resolve to a hex colour, got ${value}`);
    return value;
  };

  const pairs = [
    // [foreground, background, minimum ratio, note]
    ["--color-foreground", "--color-background", 7, "body text on the page"],
    ["--color-foreground", "--color-surface-subtle", 7, "body text on the secondary background"],
    ["--color-muted", "--color-background", 4.5, "secondary text on white"],
    ["--color-muted", "--color-surface-subtle", 4.5, "secondary text on the secondary background"],
    ["--color-subtle", "--color-background", 4.5, "tertiary text / placeholders on white"],
    ["--color-accent", "--color-background", 4.5, "accent links on white"],
    ["--color-accent-hover", "--color-background", 4.5, "accent link hover on white"],
    ["--color-success", "--color-background", 4.5, "success text on white"],
    ["--color-error", "--color-background", 4.5, "error text on white"],
    ["--color-warning", "--color-background", 4.5, "warning text on white"],
    ["--color-on-book", "--color-book", 7, "ink on the yellow CTA"],
    ["--color-on-brand", "--color-brand", 7, "ink on the brand yellow"],
    ["--color-background", "--color-primary", 7, "white text on the ink surface"],
    ["--color-primary", "--color-background", 7, "ink text on white"],
  ];

  for (const [foregroundToken, backgroundToken, minimum, note] of pairs) {
    const ratio = contrastRatio(color(foregroundToken), color(backgroundToken));
    assert.ok(
      ratio >= minimum,
      `${note}: ${foregroundToken} on ${backgroundToken} is ${ratio.toFixed(2)}:1, expected >= ${minimum}:1`,
    );
  }

  // Documentation guard: white on the brand yellow is the one pairing the
  // approved palette must never produce (it is 1.6:1).
  const whiteOnYellow = contrastRatio("#FFFFFF", color("--color-book"));
  assert.ok(
    whiteOnYellow < 3,
    `white on the brand yellow should stay a documented failure (< 3:1), got ${whiteOnYellow.toFixed(2)}:1`,
  );
});

test("Design tokens - the brand yellow never carries white text", () => {
  const violations = [];

  for (const file of sourceFiles) {
    const content = readFile(file);
    const classStrings = content.match(/"[^"\n]*"|`[^`]*`|'[^'\n]*'/g) ?? [];

    for (const classString of classStrings) {
      const byState = new Map();
      for (const { state, utility } of splitVariants(classString)) {
        const bucket = byState.get(state) ?? { yellowFill: false, whiteInk: false };
        if (utility === "bg-book" || utility === "bg-brand") bucket.yellowFill = true;
        if (utility === "text-white" || utility === "text-background") bucket.whiteInk = true;
        byState.set(state, bucket);
      }

      for (const [state, bucket] of byState) {
        if (bucket.yellowFill && bucket.whiteInk) {
          violations.push(
            `${path.relative(frontendRoot, file)} [${state || "base"}] "${classString.trim().slice(0, 120)}"`,
          );
        }
      }
    }
  }

  assert.deepStrictEqual(
    violations,
    [],
    `white text on the brand yellow is 1.6:1; use text-on-book instead:\n${violations.join("\n")}`,
  );
});

test("Design tokens - application typography is preserved", () => {
  const css = readFile(globalsCssPath);
  assert.ok(
    css.includes("--font-sans: var(--font-inter);"),
    "Inter must stay the sans font (no font swap in Phase 1)",
  );
  assert.ok(
    css.includes("--font-display: var(--font-archivo);"),
    "Archivo must stay the display font",
  );

  // The foundation previously shipped a smaller type scale; it must not come back.
  const forbiddenScales = ["--text-xs", "--text-sm", "--text-base", "--text-lg", "--text-4xl"];
  for (const scale of forbiddenScales) {
    assert.ok(
      !new RegExp(`^\\s*${scale}\\s*:`, "m").test(css),
      `globals.css must not redefine ${scale}; the Tailwind scale is the single source of truth`,
    );
    assert.ok(
      !new RegExp(`^\\s*${scale}\\s*:`, "m").test(readFile(arcTokensPath)),
      `app/arc-tokens.css must not redefine ${scale}`,
    );
  }
});

test("Design tokens - keyboard focus stays visible", () => {
  const css = readFile(globalsCssPath);
  const properties = parseCustomProperties(readFile(arcTokensPath));

  assert.strictEqual(properties.get("--arc-focus-ring-width"), "2px");
  assert.strictEqual(properties.get("--arc-focus-ring-color"), "var(--arc-black)");

  const layerMatch = css.match(/@layer\s+app-focus\s*\{[\s\S]*?\n\}/);
  assert.ok(layerMatch, "@layer app-focus must exist");
  const focusLayer = layerMatch[0];

  assert.ok(
    focusLayer.includes("outline: var(--arc-focus-ring-width) solid var(--arc-focus-ring-color);"),
    "keyboard focus must paint the Direction B ring from the foundation tokens",
  );
  assert.ok(
    focusLayer.includes(':focus:not(:focus-visible)'),
    "pointer focus rings must be suppressed only for :focus:not(:focus-visible)",
  );
  assert.ok(
    focusLayer.includes(':focus-visible:not([tabindex="-1"])'),
    'programmatic containers (tabindex="-1") must not draw a ring',
  );
  assert.ok(
    focusLayer.includes("footer :focus-visible"),
    "the dark footer needs a light focus ring to stay visible",
  );
  assert.ok(
    !/a:focus-visible\s*\{[^}]*outline:\s*none/.test(css),
    "keyboard focus must not be suppressed for links",
  );
  assert.ok(
    !/button:focus-visible\s*\{[^}]*outline:\s*none/.test(css),
    "keyboard focus must not be suppressed for buttons",
  );
});

test("Design tokens - no semantic token is declared twice", () => {
  const css = readFile(globalsCssPath);
  const counts = new Map();
  const pattern = /(--(?:color|text)-[a-z0-9-]+)\s*:/gi;
  let match;
  while ((match = pattern.exec(css)) !== null) {
    counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  }

  const duplicates = [...counts.entries()].filter(([, count]) => count > 1);
  assert.deepStrictEqual(
    duplicates,
    [],
    `duplicate token declarations: ${duplicates.map(([name, count]) => `${name} x${count}`).join(", ")}`,
  );
});
