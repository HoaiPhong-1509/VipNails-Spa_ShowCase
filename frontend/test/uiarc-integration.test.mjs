/**
 * UIArc integration guards.
 *
 * These tests do not render components. They lock in the architectural
 * constraints that are easy to break silently when updating vendored source:
 * vendor isolation, token layering, adapter-only imports and the kiosk zoom
 * policy.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, "..");

const read = (relativePath) => fs.readFileSync(path.join(frontendRoot, relativePath), "utf-8");
const exists = (relativePath) => fs.existsSync(path.join(frontendRoot, relativePath));

function listSourceFiles(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(target);
    return /\.(tsx?|mts)$/.test(entry.name) ? [target] : [];
  });
}

test("UIArc integration - free vendor source, license and adapters exist", () => {
  const requiredVendorFiles = [
    "components/arc/LICENSE",
    "components/arc/README.md",
    "components/arc/foundation.css",
    "components/arc/motion-tokens.ts",
    "components/arc/lib/motion-tokens.ts",
    "components/arc/button/button.tsx",
    "components/arc/button/button.module.css",
    "components/arc/input/input.tsx",
    "components/arc/input/input.module.css",
    "components/arc/alert/alert.tsx",
    "components/arc/alert/alert.module.css",
    "components/arc/stepper/stepper.tsx",
    "components/arc/stepper/stepper.module.css",
    "components/arc/textarea/textarea.tsx",
    "components/arc/textarea/textarea.module.css",
    "components/arc/chip-group/chip-group.tsx",
    "components/arc/chip-group/chip-group.module.css",
    "components/arc/copy-button/copy-button.tsx",
    "components/arc/copy-button/copy-button.module.css",
    "components/arc/lib/use-copy-feedback.ts",
    "components/arc/checkbox/checkbox.tsx",
    "components/arc/checkbox/checkbox.module.css",
    "components/arc/radio-cards/radio-cards.tsx",
    "components/arc/radio-cards/radio-cards.module.css",
    "components/arc/segmented-control/segmented-control.tsx",
    "components/arc/segmented-control/segmented-control.module.css",
    "components/arc/badge/badge.tsx",
    "components/arc/badge/badge.module.css",
    "components/arc/search-field/search-field.tsx",
    "components/arc/search-field/search-field.module.css",
    "components/arc/progress/progress.tsx",
    "components/arc/progress/progress.module.css",
    "components/arc/empty-state/empty-state.tsx",
    "components/arc/empty-state/empty-state.module.css",
    "components/arc/notification-center/notification-center.tsx",
    "components/arc/notification-center/notification-center.module.css",
    "components/arc/button-group/button-group.tsx",
    "components/arc/button-group/button-group.module.css",
    "components/arc/slider/slider.tsx",
    "components/arc/slider/slider.module.css",
    "components/arc/toast-stack/toast-stack.tsx",
    "components/arc/toast-stack/toast-stack.module.css",
    "components/arc/animated-counter/animated-counter.tsx",
    "components/arc/animated-counter/animated-counter.module.css",
    "components/arc/metric-card/metric-card.tsx",
    "components/arc/metric-card/metric-card.module.css",
    "components/arc/line-chart/line-chart.tsx",
    "components/arc/line-chart/line-chart.module.css",
    "components/arc/donut-chart/donut-chart.tsx",
    "components/arc/donut-chart/donut-chart.module.css",
    "components/arc/theme-switch/theme-switch.tsx",
    "components/arc/theme-switch/theme-switch.module.css",
    "components/arc/drawer/drawer.tsx",
    "components/arc/drawer/drawer.module.css",
  ];
  for (const file of requiredVendorFiles) {
    assert.ok(exists(file), `${file} must exist`);
  }

  const license = read("components/arc/LICENSE");
  assert.match(license, /MIT License/);
  assert.match(license, /Elia Kuratli/);

  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies.motion, "15.0.3", "motion must be pinned exactly");
  assert.equal(pkg.dependencies["@radix-ui/react-checkbox"], "1.4.5", "@radix-ui/react-checkbox must be pinned exactly");
  assert.equal(pkg.dependencies["@radix-ui/react-dialog"], "1.3.6", "@radix-ui/react-dialog must be pinned exactly");
  assert.equal(pkg.dependencies["@radix-ui/react-popover"], "1.4.0", "@radix-ui/react-popover must be pinned exactly");

  for (const adapter of [
    "components/ui/Button.tsx",
    "components/ui/Input.tsx",
    "components/ui/Textarea.tsx",
    "components/ui/Alert.tsx",
    "components/ui/ProgressStepper.tsx",
    "components/ui/ChipGroup.tsx",
    "components/ui/CopyButton.tsx",
    "components/ui/Checkbox.tsx",
    "components/ui/RadioCards.tsx",
    "components/ui/SegmentedControl.tsx",
    "components/ui/Badge.tsx",
    "components/ui/SearchField.tsx",
    "components/ui/Progress.tsx",
    "components/ui/EmptyState.tsx",
    "components/ui/NotificationCenter.tsx",
    "components/ui/ButtonGroup.tsx",
    "components/ui/Slider.tsx",
    "components/ui/ToastStack.tsx",
    "components/ui/MetricCard.tsx",
    "components/ui/LineChart.tsx",
    "components/ui/DonutChart.tsx",
    "components/ui/ThemeSwitch.tsx",
    "components/ui/Drawer.tsx",
  ]) {
    assert.ok(exists(adapter), `${adapter} adapter must exist`);
  }
});

test("UIArc integration - foundation bridge is scoped and layered", () => {
  const css = read("components/arc/foundation.css").replace(/\/\*[\s\S]*?\*\//g, "");

  assert.ok(
    css.includes("@layer arc-foundation {"),
    "the bridge must live in @layer arc-foundation",
  );
  assert.ok(!css.includes("!important"), "the bridge must not use !important");
  assert.ok(!/\[data-theme/.test(css), "the bridge must not ship theme selectors");
  assert.ok(!/\[data-accent/.test(css), "the bridge must not ship accent selectors");
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), "the bridge must use --arc-* tokens, not raw hex");

  // Only .arc-ui selectors are allowed: no global element/root resets.
  const selectors = css
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.endsWith("{") && !line.startsWith("@"))
    .map((line) => line.slice(0, -1).trim())
    .filter(Boolean);
  assert.ok(selectors.length > 0, "the bridge must define .arc-ui tokens");
  for (const selector of selectors) {
    const parts = selector.split(",").map((part) => part.trim());
    for (const part of parts) {
      assert.ok(
        part.startsWith(".arc-ui"),
        `bridge selector must be scoped to .arc-ui, found: ${part}`,
      );
    }
  }

  // Typography stays owned by Tailwind/globals; the bridge only exposes the
  // UIArc field-size token (which is not Tailwind's text scale).
  for (const token of ["--text-xs", "--text-sm", "--text-base", "--font-display", "--font-sans"]) {
    assert.ok(
      !new RegExp(`\\s${token}\\s*:`).test(css),
      `the bridge must not redefine ${token}`,
    );
  }

  assert.ok(
    read("app/globals.css").includes('@import "../components/arc/foundation.css";'),
    "globals.css must import the scoped foundation bridge",
  );
});

test("UIArc integration - vendor CSS modules sit under app layers", () => {
  const cssModules = [
    "components/arc/button/button.module.css",
    "components/arc/input/input.module.css",
    "components/arc/alert/alert.module.css",
    "components/arc/stepper/stepper.module.css",
    "components/arc/textarea/textarea.module.css",
    "components/arc/chip-group/chip-group.module.css",
    "components/arc/copy-button/copy-button.module.css",
    "components/arc/checkbox/checkbox.module.css",
    "components/arc/radio-cards/radio-cards.module.css",
    "components/arc/segmented-control/segmented-control.module.css",
    "components/arc/badge/badge.module.css",
    "components/arc/search-field/search-field.module.css",
    "components/arc/progress/progress.module.css",
    "components/arc/empty-state/empty-state.module.css",
    "components/arc/notification-center/notification-center.module.css",
    "components/arc/button-group/button-group.module.css",
    "components/arc/slider/slider.module.css",
    "components/arc/toast-stack/toast-stack.module.css",
    "components/arc/animated-counter/animated-counter.module.css",
    "components/arc/metric-card/metric-card.module.css",
    "components/arc/line-chart/line-chart.module.css",
    "components/arc/donut-chart/donut-chart.module.css",
    "components/arc/theme-switch/theme-switch.module.css",
    "components/arc/drawer/drawer.module.css",
  ];

  for (const file of cssModules) {
    const css = read(file).trim();
    assert.ok(
      css.startsWith("@layer components {") && css.endsWith("}"),
      `${file} must be wrapped in @layer components so utilities and app-focus stay authoritative`,
    );
  }
});

test("UIArc integration - application code imports adapters, not vendor internals", () => {
  const appFiles = [
    ...listSourceFiles(path.join(frontendRoot, "app")),
    ...listSourceFiles(path.join(frontendRoot, "components")),
  ].filter((file) => {
    const relative = path.relative(frontendRoot, file).replaceAll("\\", "/");
    return !relative.startsWith("components/arc/") && !relative.startsWith("components/ui/");
  });

  for (const file of appFiles) {
    const content = fs.readFileSync(file, "utf-8");
    assert.ok(
      !/from\s+["'][^"']*components\/arc\//.test(content),
      `${path.relative(frontendRoot, file)} must import through components/ui adapters, not components/arc directly`,
    );
  }

  assert.match(
    read("components/ui/Button.tsx"),
    /\.\.\/arc\/button\/button/,
    "Button adapter must render the vendored UIArc button",
  );
  assert.match(
    read("components/ui/Input.tsx"),
    /\.\.\/arc\/input\/input/,
    "Input adapter must render the vendored UIArc input",
  );
  assert.match(
    read("components/ui/Alert.tsx"),
    /\.\.\/arc\/alert\/alert/,
    "Alert adapter must render the vendored UIArc alert",
  );
  assert.match(
    read("components/ui/ProgressStepper.tsx"),
    /\.\.\/arc\/stepper\/stepper/,
    "ProgressStepper adapter must render the vendored UIArc stepper",
  );
  assert.match(
    read("components/ui/Textarea.tsx"),
    /\.\.\/arc\/textarea\/textarea/,
    "Textarea adapter must render the vendored UIArc textarea",
  );
  assert.match(
    read("components/ui/ChipGroup.tsx"),
    /\.\.\/arc\/chip-group\/chip-group/,
    "ChipGroup adapter must render the vendored UIArc chip-group",
  );
  assert.match(
    read("components/ui/CopyButton.tsx"),
    /\.\.\/arc\/copy-button\/copy-button/,
    "CopyButton adapter must render the vendored UIArc copy-button",
  );
  assert.match(
    read("components/ui/Checkbox.tsx"),
    /\.\.\/arc\/checkbox\/checkbox/,
    "Checkbox adapter must render the vendored UIArc checkbox",
  );
  assert.match(
    read("components/ui/RadioCards.tsx"),
    /\.\.\/arc\/radio-cards\/radio-cards/,
    "RadioCards adapter must render the vendored UIArc radio-cards",
  );
  assert.match(
    read("components/ui/SegmentedControl.tsx"),
    /\.\.\/arc\/segmented-control\/segmented-control/,
    "SegmentedControl adapter must render the vendored UIArc segmented-control",
  );
  assert.match(
    read("components/ui/Badge.tsx"),
    /\.\.\/arc\/badge\/badge/,
    "Badge adapter must render the vendored UIArc badge",
  );
  assert.match(
    read("components/ui/SearchField.tsx"),
    /\.\.\/arc\/search-field\/search-field/,
    "SearchField adapter must render the vendored UIArc search-field",
  );
  assert.match(
    read("components/ui/Progress.tsx"),
    /\.\.\/arc\/progress\/progress/,
    "Progress adapter must render the vendored UIArc progress",
  );
  assert.match(
    read("components/ui/EmptyState.tsx"),
    /\.\.\/arc\/empty-state\/empty-state/,
    "EmptyState adapter must render the vendored UIArc empty-state",
  );
  assert.match(
    read("components/ui/NotificationCenter.tsx"),
    /\.\.\/arc\/notification-center\/notification-center/,
    "NotificationCenter adapter must render the vendored UIArc notification-center",
  );
  assert.match(
    read("components/ui/ButtonGroup.tsx"),
    /\.\.\/arc\/button-group\/button-group/,
    "ButtonGroup adapter must render the vendored UIArc button-group",
  );
  assert.match(
    read("components/ui/Slider.tsx"),
    /\.\.\/arc\/slider\/slider/,
    "Slider adapter must render the vendored UIArc slider",
  );
  assert.match(
    read("components/ui/ToastStack.tsx"),
    /\.\.\/arc\/toast-stack\/toast-stack/,
    "ToastStack adapter must render the vendored UIArc toast-stack",
  );
  assert.match(
    read("components/ui/MetricCard.tsx"),
    /\.\.\/arc\/metric-card\/metric-card/,
    "MetricCard adapter must render the vendored UIArc metric-card",
  );
  assert.match(
    read("components/ui/LineChart.tsx"),
    /\.\.\/arc\/line-chart\/line-chart/,
    "LineChart adapter must render the vendored UIArc line-chart",
  );
  assert.match(
    read("components/ui/DonutChart.tsx"),
    /\.\.\/arc\/donut-chart\/donut-chart/,
    "DonutChart adapter must render the vendored UIArc donut-chart",
  );
  assert.match(
    read("components/ui/ThemeSwitch.tsx"),
    /\.\.\/arc\/theme-switch\/theme-switch/,
    "ThemeSwitch adapter must render the vendored UIArc theme-switch",
  );
  assert.match(
    read("components/ui/Drawer.tsx"),
    /\.\.\/arc\/drawer\/drawer/,
    "Drawer adapter must render the vendored UIArc drawer",
  );

  // Public booking consumes the shared adapter through its existing Stepper component.
  const bookingStepper = read("app/(public)/book/_components/Stepper.tsx");
  assert.match(bookingStepper, /components\/ui\/ProgressStepper/);
  assert.match(bookingStepper, /<ProgressStepper/);

  // Kiosk management, customer check-in and kiosk setup use the shared Button adapter.
  const checkin = read("components/kiosk/CheckinContent.tsx");
  const setup = read("components/kiosk/SetupContent.tsx");
  const kioskAdmin = read("components/admin/KioskAdmin.tsx");
  for (const [name, content] of [
    ["CheckinContent", checkin],
    ["SetupContent", setup],
    ["KioskAdmin", kioskAdmin],
  ]) {
    assert.match(
      content,
      /from\s+["']@\/components\/ui\/Button["']/,
      `${name} must use the shared Button adapter`,
    );
  }
  assert.match(checkin, /<Button[\s\S]*?size="xl"/, "kiosk CTA must keep its large touch target");
  assert.match(setup, /<Button[\s\S]*?isLoading={isSubmitting}/, "kiosk setup must use the adapter loading state");
});

test("UIArc integration - kiosk zoom policy stays unchanged", () => {
  const layout = read("app/checkin/layout.tsx");
  assert.match(layout, /initialScale:\s*1\b/);
  assert.match(layout, /maximumScale:\s*1\b/);
  assert.match(layout, /userScalable:\s*false\b/);
});

test("UIArc integration - submit buttons disable natively during loading and settings handlers guard re-entry", () => {
  const buttonAdapter = read("components/ui/Button.tsx");
  assert.match(
    buttonAdapter,
    /type === "submit" && Boolean\(isLoading\)/,
    "Button adapter must reflect isLoading in native disabled only for submit buttons",
  );
  assert.match(
    buttonAdapter,
    /disabled=\{effectiveDisabled\}/,
    "Button adapter must pass effectiveDisabled to ArcButton",
  );

  const settingsPage = read("app/admin/(dashboard)/business-settings/page.tsx");
  assert.match(settingsPage, /isSubmittingRef\s*=\s*React\.useRef\(false\)/);
  assert.equal(
    (settingsPage.match(/if \(isSubmittingRef\.current\) return;/g) ?? []).length,
    3,
    "saveSettings, handleSaveDayHours, and handleSaveAllHours must guard against concurrent submits",
  );
});

test("UIArc integration - admin check-in, customers, and events adopt MetricCard via adapter", () => {
  for (const rel of [
    "app/admin/(dashboard)/check-in/page.tsx",
    "app/admin/(dashboard)/customers/page.tsx",
    "app/admin/(dashboard)/events/page.tsx",
  ]) {
    const src = read(rel);
    assert.match(
      src,
      /components\/ui\/MetricCard/,
      `${rel} must import MetricCard through components/ui/MetricCard`,
    );
    assert.match(
      src,
      /<MetricCard\b/,
      `${rel} must render <MetricCard>`,
    );
    assert.doesNotMatch(
      src,
      /components\/arc\//,
      `${rel} must not import raw vendor modules from components/arc/`,
    );
  }
});

test("UIArc integration - Admin Header ThemeSwitch and dark theme isolation", () => {
  const topBar = read("components/admin/AdminTopBar.tsx");
  assert.match(
    topBar,
    /from\s+["']\.\.\/ui\/ThemeSwitch["']/,
    "AdminTopBar must import ThemeSwitch via components/ui/ThemeSwitch",
  );
  assert.match(topBar, /<ThemeSwitch\b/, "AdminTopBar must render <ThemeSwitch>");
  assert.match(
    topBar,
    /from\s+["']\.\.\/ui\/Drawer["']/,
    "AdminTopBar must import Drawer via components/ui/Drawer",
  );
  assert.match(topBar, /<Drawer\b/, "AdminTopBar must render <Drawer>");
  assert.doesNotMatch(
    topBar,
    /components\/arc\//,
    "AdminTopBar must not import raw vendor modules from components/arc/",
  );

  const adminThemeCss = read("app/admin/admin-theme.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!adminThemeCss.includes("!important"), "admin-theme.css must not use !important");
  assert.match(
    adminThemeCss,
    /html\[data-admin-theme="dark"\]/,
    "admin-theme.css must scope dark tokens under html[data-admin-theme=\"dark\"]",
  );

  const selectorLines = adminThemeCss
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && (line.endsWith("{") || line.endsWith(",")) && !line.startsWith("@"));
  assert.ok(selectorLines.length > 0, "admin-theme.css must declare dark-mode selectors");
  for (const line of selectorLines) {
    assert.ok(
      line.startsWith('html[data-admin-theme="dark"]'),
      `admin-theme.css selector must be scoped to html[data-admin-theme="dark"], found: ${line}`,
    );
  }

  assert.doesNotMatch(
    read("app/arc-tokens.css"),
    /data-admin-theme/,
    "app/arc-tokens.css must stay untouched by admin theme selectors",
  );
  assert.doesNotMatch(
    read("components/arc/foundation.css"),
    /data-admin-theme/,
    "components/arc/foundation.css must stay untouched by admin theme selectors",
  );
});
