# Vendored UIArc components

Source: https://uiarc.dev (official registry: `https://uiarc.dev/r/<name>.json`)
Repository: https://github.com/kuratlielia/uiarc
License: MIT (see `LICENSE`), copyright 2026 Elia Kuratli.

Only **Free** (MIT) registry items are vendored here. Pro items are not used.

## Included items

| Item | Registry source | Local files |
| --- | --- | --- |
| `arc-motion-tokens` | `https://uiarc.dev/r/arc-motion-tokens.json` | `motion-tokens.ts`, `lib/motion-tokens.ts` |
| `button` | `https://uiarc.dev/r/button.json` | `button/button.tsx`, `button/button.module.css` |
| `input` | `https://uiarc.dev/r/input.json` | `input/input.tsx`, `input/input.module.css` |
| `alert` | `https://uiarc.dev/r/alert.json` | `alert/alert.tsx`, `alert/alert.module.css` |
| `stepper` | `https://uiarc.dev/r/stepper.json` | `stepper/stepper.tsx`, `stepper/stepper.module.css` |
| `textarea` | `https://uiarc.dev/r/textarea.json` | `textarea/textarea.tsx`, `textarea/textarea.module.css` |
| `chip-group` | `https://uiarc.dev/r/chip-group.json` | `chip-group/chip-group.tsx`, `chip-group/chip-group.module.css` |
| `copy-button` | `https://uiarc.dev/r/copy-button.json` | `copy-button/copy-button.tsx`, `copy-button/copy-button.module.css`, `lib/use-copy-feedback.ts` |
| `checkbox` | `https://uiarc.dev/r/checkbox.json` | `checkbox/checkbox.tsx`, `checkbox/checkbox.module.css` |
| `radio-cards` | `https://uiarc.dev/r/radio-cards.json` | `radio-cards/radio-cards.tsx`, `radio-cards/radio-cards.module.css` |
| `segmented-control` | `https://uiarc.dev/r/segmented-control.json` | `segmented-control/segmented-control.tsx`, `segmented-control/segmented-control.module.css` |
| `badge` | `https://uiarc.dev/r/badge.json` | `badge/badge.tsx`, `badge/badge.module.css` |
| `search-field` | `https://uiarc.dev/r/search-field.json` | `search-field/search-field.tsx`, `search-field/search-field.module.css` |
| `progress` | `https://uiarc.dev/r/progress.json` | `progress/progress.tsx`, `progress/progress.module.css` |
| `empty-state` | `https://uiarc.dev/r/empty-state.json` | `empty-state/empty-state.tsx`, `empty-state/empty-state.module.css` |
| `notification-center` | `https://uiarc.dev/r/notification-center.json` | `notification-center/notification-center.tsx`, `notification-center.module.css` |
| `button-group` | `https://uiarc.dev/r/button-group.json` | `button-group/button-group.tsx`, `button-group/button-group.module.css` |
| `slider` | `https://uiarc.dev/r/slider.json` | `slider/slider.tsx`, `slider/slider.module.css` |
| `toast-stack` | `https://uiarc.dev/r/toast-stack.json` | `toast-stack/toast-stack.tsx`, `toast-stack/toast-stack.module.css` |
| `animated-counter` | `https://uiarc.dev/r/animated-counter.json` | `animated-counter/animated-counter.tsx`, `animated-counter/animated-counter.module.css` |
| `metric-card` | `https://uiarc.dev/r/metric-card.json` | `metric-card/metric-card.tsx`, `metric-card/metric-card.module.css` |
| `line-chart` | `https://uiarc.dev/r/line-chart.json` | `line-chart/line-chart.tsx`, `line-chart/line-chart.module.css` |
| `donut-chart` | `https://uiarc.dev/r/donut-chart.json` | `donut-chart/donut-chart.tsx`, `donut-chart/donut-chart.module.css` |
| `theme-switch` | `https://uiarc.dev/r/theme-switch.json` | `theme-switch/theme-switch.tsx`, `theme-switch/theme-switch.module.css` |
| `drawer` | `https://uiarc.dev/r/drawer.json` | `drawer/drawer.tsx`, `drawer/drawer.module.css` |

Upstream install docs offer `npx shadcn@latest add ...` or a manual copy. This
project does not use the shadcn CLI (`shadcn init` was explicitly avoided), so
the source files were copied from the registry and checked in under
`components/arc/**`.

## Local adaptations

1. **CSS modules are wrapped in `@layer components`.** The app declares
   `arc-foundation, theme, base, components, utilities, app-focus` in
   `app/globals.css`, so vendor component styles sit below Tailwind utilities
   and below the app's keyboard focus floor. This prevents unlayered vendor CSS
   from overriding application styles or hiding focus rings.
2. **No upstream `foundation.css`.** The global upstream foundation (theme
   scales, dark/accent selectors, element resets, `!important` focus rules) is
   replaced by `foundation.css`, a `.arc-ui`-scoped bridge that maps UIArc's
   internal token names onto the project's `--arc-*` tokens.
3. **`input.tsx`, `textarea.tsx`, `search-field.tsx`, and `empty-state.tsx` optional props.** The existing app `Input` API has an
   optional `label`; the vendored components omit `<label>` when no
   label is supplied. `empty-state.tsx` makes `description` optional so single-line
   empty states preserve exact original copy. `textarea.module.css` aligns `:focus-visible` with
   `input.module.css` so `@layer app-focus` owns the focus ring.
4. **`chip-group.module.css` density & Direction B selection.** Removed the global
   `:root:not([data-arc-density="comfortable"])` selector in favor of direct
   scoped `.body`/`.check` padding, and mapped selected chip surface onto
   `var(--foreground)` + `var(--accent-subtle)`.
5. **`search-field` shell border & focus ownership.** `.shell` uses a soft neutral
   resting border (`--border`) and shows `--foreground` on `:focus-within`; the
   inner input sets `data-arc-search-input=""` so `@layer app-focus` avoids a
   duplicate inner rectangular outline.
6. **`notification-center` live-synced props & slots.** Uses live `notifications`
   and `unreadCount` props, replaces unused `Avatar` with Lucide tone icons,
   exposes `headerActions`/`footer`/`onSelect`/`onMarkRead`/`onMarkAllRead`
   slots, and applies `arc-ui` + `panelClassName` to the Radix portal panel.
7. **`button-group` without unused dropdown dependency.** Omits the unused
   `@radix-ui/react-dropdown-menu` overflow menu branch (avoiding an unapproved
   package addition) and adds an optional semantic `tone` (`default`, `accent`,
   `danger`, `warning`) per segment.
8. **`toast-stack` semantic card role.** Adds `role={toast.type === "error" ? "alert" : "status"}` on each toast card so screen readers and integration tests locate individual status/error toasts cleanly.
9. **`metric-card` formatting, flat border card, borderless chip & card props.** Exposes optional `prefix`, `decimals`, `displayValue`, `context`, `changeTone`, `onClick`, and `className` props so numeric counters, status text cards, and interactive KPI tiles share one card component. Uses a flat border-only `.card` (no resting `box-shadow`), and neutral `.top small` chips use a borderless `--surface-muted` pill to match `data-trend` chips and Admin borderless chip styling.
10. App code imports through the adapters in `components/ui/*`, never directly
   from this directory, except for type-only references.

When updating a vendored component, re-check these adaptations and keep the
MIT notice.
