---
name: "HadirinAja Backoffice · Nexus"
description: "Design system for the HadirinAja management backoffice, adapted from the Nexus B2B analytics reference."
version: "1.0.0"
status: "Adopted by the Owner on 2026-11-24 for the backoffice redesign"
scope: "Backoffice only. Employee, kiosk, sign-in and public pages keep the default tokens."
reference:
  html: "nexus_business_analytics_dashboard.html (Owner-supplied, outside git)"
  spec: "Nexus Analytics Design System v1.0.0 (Owner-supplied, outside git)"
tokens:
  colors:
    primary: "#5347CE"
    primary-hover: "#4338CA"
    primary-soft: "#EEF2FF"
    primary-content: "#FFFFFF"
    secondary: "#887CFD"
    accent-blue: "#4896FE"
    accent-teal: "#16C8C7"
    accent-teal-soft: "#7CE7E6"
    background: "#F4F5F8"
    surface: "#FFFFFF"
    surface-subtle: "#F9FAFB"
    text-primary: "#111827"
    text-secondary: "#6B7280"
    text-muted: "#9CA3AF"
    border: "#E6E8EE"
    border-strong: "#D1D5DB"
    border-hover: "#D5D9E4"
    success-bg: "#E6F8F3"
    success-text: "#0F766E"
    error-bg: "#FEECEF"
    error-fill: "#E11D48"
    error-text: "#BE123C"
    warning-bg: "#FFF4E6"
    warning-text: "#A85B10"
  typography:
    font-sans: "'Inter Variable', 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif"
    font-features: '"cv02", "cv03", "cv04", "cv11"'
    scale:
      kpi-lg: { size: "1.75rem", lineHeight: "1.15", weight: "700", letterSpacing: "-0.025em" }
      h1: { size: "1.5rem", lineHeight: "1.25", weight: "600", letterSpacing: "-0.02em" }
      h2: { size: "1.125rem", lineHeight: "1.35", weight: "600", letterSpacing: "-0.01em" }
      h3: { size: "0.9375rem", lineHeight: "1.4", weight: "500", letterSpacing: "0" }
      heading: { size: "0.875rem", lineHeight: "1.4", weight: "500", letterSpacing: "0" }
      body-sm: { size: "0.8125rem", lineHeight: "1.5", weight: "400", letterSpacing: "0" }
      caption: { size: "0.75rem", lineHeight: "1.5", weight: "400", letterSpacing: "0" }
      caption-xs: { size: "0.6875rem", lineHeight: "1.4", weight: "600", letterSpacing: "0.05em" }
  spacing: { xs: "4px", sm: "8px", md: "12px", lg: "16px", xl: "20px", 2xl: "24px", 3xl: "32px" }
  radius: { chip: "5px", sm: "6px", md: "8px", lg: "12px", xl: "14px", full: "9999px" }
  shadows:
    card: "0 1px 2px 0 rgba(17, 24, 39, 0.03)"
    dropdown: "0 10px 15px -3px rgba(17, 24, 39, 0.08), 0 4px 6px -4px rgba(17, 24, 39, 0.04)"
  motion: { duration: "150ms", easing: "ease-out" }
---

# HadirinAja Backoffice · Nexus

This file is the reference for every backoffice screen. When a screen and this
file disagree, this file wins; change it here first, then in code.

## 1. Scope and activation

- The theme is active only when `<html data-theme="nexus">` is set. The root
  route sets it from the path (`src/lib/backoffice-theme.ts`): `/reports`,
  `/scheduling`, `/approvals`, `/access`, `/settings`, `/workspace`, `/ui-kit`
  and the backoffice dev previews.
- Employee, kiosk, sign-in, activation and public pages keep the default
  `:root` tokens. They are live from 2026-11-30 and must not change as a side
  effect of backoffice work.
- The theme lives on `<html>`, so dialogs, popovers, menus and toasts rendered
  in portals inherit it.
- Paths shared with employees are decided by the shell, not the path. Employees
  open `/scheduling` inside `EmployeeShell`, which claims the default theme
  while mounted (`useEmployeeThemeScope`), and the root route honours the claim.
- `/ui-kit?theme=default` previews components with the default (employee)
  theme. The header switch toggles it.

## 2. Visual philosophy

Low noise, high clarity, bento layout. A soft cool-gray canvas (`#F4F5F8`)
carries white containers that lift through a 1px hairline (`#E6E8EE`) and an
almost invisible shadow, never through heavy elevation. Color is spent on
meaning: the primary indigo marks the active navigation item, the focused bar,
progress fills and the main action. Everything else is neutral.

## 3. Color

Tokens are defined in `src/styles.css` under `:root[data-theme="nexus"]` and
reuse the existing shadcn names, so components need no color changes.

| Role | Token | Value |
| --- | --- | --- |
| Canvas | `--background`, `--canvas`, `--muted` | `#F4F5F8` |
| Surface | `--card`, `--popover`, `--surface` | `#FFFFFF` |
| Subtle surface, row hover | `--surface-wash`, `--accent` | `#F9FAFB` |
| Text | `--foreground` | `#111827` |
| Secondary text | `--muted-foreground` | `#6B7280` |
| Placeholder, decorative icons | `--text-tertiary` | `#9CA3AF` |
| Hairline | `--border`, `--input` | `#E6E8EE` |
| Hover hairline | `--border-hover` | `#D5D9E4` |
| Strong border | `--border-strong` | `#D1D5DB` |
| Primary | `--primary`, `--ring` | `#5347CE` |
| Primary hover | `--primary-hover` | `#4338CA` |
| Primary soft | `--secondary`, `--brand-50` | `#EEF2FF` |
| Text on primary soft | `--secondary-foreground`, `--brand-700` | `#4338CA` |
| Success fill / soft / text | `--success` / `--success-soft` / `--success-strong` | `#16C8C7` / `#E6F8F3` / `#0F766E` |
| Danger fill / soft / text | `--destructive` / `--danger-soft` / `--danger-strong` | `#E11D48` / `#FEECEF` / `#BE123C` |
| Warning soft / text | `--warning-soft` / `--warning-strong` | `#FFF4E6` / `#A85B10` |

**Data spectrum.** Multi-series charts use the harmonic indigo-to-cyan scale
`--chart-1`..`--chart-5`: `#5347CE`, `#887CFD`, `#4896FE`, `#16C8C7`,
`#7CE7E6`. Neutral remainder segments use `--chart-neutral` (`#E5E7EB`); idle
bars use `--chart-track` (`#EAECEF`) and `--chart-track-hover` (`#DCE0E8`).
The focused bar is the only one in `--primary`.

**Warning.** The reference has no warning color, but the product needs one
for states such as "Menunggu persetujuan". The existing warning tokens stay.

### Measured contrast

Measured with the WCAG 2.x relative-luminance formula on 2026-11-24.

| Pair | Ratio | Result |
| --- | --- | --- |
| `#111827` on `#FFFFFF` | 17.74 | AA |
| `#6B7280` on `#FFFFFF` | 4.83 | AA |
| `#6B7280` on `#F4F5F8` | 4.43 | Below AA for body text |
| `#FFFFFF` on `#5347CE` | 6.64 | AA |
| `#4338CA` on `#EEF2FF` | 7.07 | AA |
| `#0F766E` on `#E6F8F3` | 4.97 | AA |
| `#E11D48` on `#FEECEF` | 4.13 | Below AA, not used for text |
| `#BE123C` on `#FEECEF` | 5.52 | AA |
| `#9CA3AF` on `#FFFFFF` | 2.54 | Decorative only |

Rules that follow:

- The reference pairs `#E11D48` text with `#FEECEF` and claims AA. It measures
  4.13:1, so danger text uses `#BE123C`. `#E11D48` stays for fills and icons.
- `#9CA3AF` never carries information: placeholders, decorative icons and
  disabled states only. Navigation group labels and table heads use
  `--muted-foreground`, not `#9CA3AF` as the reference does.
- Secondary text sits on white surfaces. Directly on the canvas, use
  `--foreground` or text of at least 14px semibold.

## 4. Typography

Inter Variable with the character variants `cv02 cv03 cv04 cv11`. Numbers in
KPIs, tables, chart labels and ratios use `tabular-nums`.

Use the semantic utilities. Under the Nexus theme they resolve to:

| Utility | Role | Size / line / weight / tracking |
| --- | --- | --- |
| `text-display` | KPI value | 28 / 1.15 / 700 / -0.025em |
| `text-title` | Page title (H1) | 24 / 1.25 / 600 / -0.02em |
| `text-subtitle` | Section title (H2) | 18 / 1.35 / 600 / -0.01em |
| `text-lead` | Emphasised paragraph (H3) | 15 / 1.4 |
| `text-heading` | Card title | 14 / 1.4 / 500 |
| `text-body` | Body | 13 / 1.5 / 400 |
| `text-label` | Labels, nav items | 13 / 1.4 / 500 |
| `text-caption` | Hints, helper text (muted) | 12 / 1.5 / 400 |
| `text-overline` | Nav groups, table heads (muted, uppercase) | 11 / 1.4 / 600 / 0.05em |

Table heads are the one exception at 10px with `0.06em` tracking, built into
`TableHead`.

## 5. Layout and components

### Shell

- Sidebar 240px, white, hairline right border, sticky full height. Brand at the
  top, navigation groups with `text-overline` labels, the organization switcher
  and account block pinned at the bottom.
- Nav item: 13px medium, 8px radius, about 36px tall. Idle in
  `--muted-foreground`, hover `--surface-wash`. Active uses the canvas fill,
  `--foreground` text and the icon in `--primary`.
- Top bar 64px, white, hairline bottom border, sticky. Holds only controls the
  product has (organization switch, account). No decorative search, gift or
  notification icons without a working feature behind them.
- Main content: 24px gutter (16px under 640px), max width 1440px, 20px between
  rows.

### Page header

Title (`text-title`) on the left; compact controls on the right in one row:
date pill, filters, secondary actions. Controls are 32px outline buttons.

### Bento grid

12-column grid on `lg`, 20px gap. Common splits are 3 equal KPI cards, then
7/5 and 5/7 rows. Below `md`, a single column.

### Card (`Card`, `PanelCard`, `StatCard`)

- 14px radius, 20px padding, hairline border, `--shadow-surface`. On hover the
  border moves to `--border-hover` in 150ms.
- Header: 16px icon in `--muted-foreground`, 14px medium title, optional
  12px description, and compact actions on the trailing edge (28px buttons,
  7px radius).
- KPI (`StatCard`): 13px muted label with a 16px icon, optional info tooltip,
  28px bold value with an inline 6px-radius chip, one caption line.

### Controls

| Control | Height | Radius | Text |
| --- | --- | --- | --- |
| Button `default` | 32px | 8px | 12px / 500 |
| Button `sm`, card header controls | 28px | 7px | 11px / 500 |
| Button `lg`, `xl` | 36px | 8px | 13px / 500 |
| Icon button `icon` / `icon-sm` | 32px / 28px | 8px / 7px | 16px / 14px icon |
| Input, search | 36px | 8px | 13px, canvas fill, primary border on focus |
| Native select, select | 32px (`sm` 28px) | 8px (`sm` 7px) | 12px / 500 |
| Badge, status chip | auto, 2px × 8px padding | 6px | 11px / 600 |
| Tabs (segmented) | 32px track, 28px items | 8px / 6px | 12px / 500 |

The Owner chose on 2026-11-24 to follow these reference sizes exactly, below
the 44px target the earlier backoffice rules required. They meet WCAG 2.2 AA
(24px minimum). Employee and kiosk screens keep 44px and up.

Nested radii stay concentric: a 14px card holds 8px controls and 6px chips.

### Table

Head band on the canvas fill with 8px rounded ends, 36px tall, 10px uppercase
labels. Rows are 13px with a hairline divider and a `--surface-wash` hover;
numbers right-aligned in `tabular-nums`. Ratios use `RateBar` (6px track,
primary fill, caption value).

### Overlays and feedback

Dialogs, sheets and popovers use 14px radius and `--shadow-overlay`. Toasts
come from sonner; failures keep the layout and offer `Coba lagi`.

## 6. Motion

Color, border and shadow changes take 150ms `ease-out`. Bars and progress
widths take 200ms. Respect `prefers-reduced-motion`.

## 7. Content rules

- No invented statistics, deltas or people. The reference shows period-over-
  period deltas; show them only when the API provides the comparison.
- Sample data in previews and the UI kit is labelled as sample data.
- Copy follows `docs/ux-writing-standard.md` (Indonesian, sentence case).
- Visible focus on every interactive element; Escape closes overlays and focus
  returns to the trigger.

## 8. Implementation

- Tokens: `src/styles.css`, block `:root[data-theme="nexus"]`. Default values
  live in `:root`. Radii resolve through `--ui-radius-*`, so `rounded-*`
  utilities rescale with the theme.
- Density: shared primitives in `src/components/ui` carry `nexus:` variant
  classes (`@custom-variant nexus`). Never change their default classes for a
  backoffice need; add a `nexus:` class instead.
- Blocks: `src/components/backoffice-blocks.tsx` (`StatCard`, `PanelCard`,
  `RateBar`).
- Icons: `lucide-react` in backoffice blocks and navigation, matching the
  reference.
- UI kit: `/ui-kit` documents tokens, contrast and blocks in both themes.

## 9. Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-24 | Adopt Nexus as the backoffice design system and redesign the backoffice to match the reference. Supersedes the "Dashboard 3 treatment" in `docs/backoffice-dashboard3-coverage.md` for visuals. | Owner |
| 2026-11-24 | Scope the theme to the backoffice; employee and kiosk keep the default tokens. | Owner |
| 2026-11-24 | Use the reference control sizes (28–36px), replacing the 44px backoffice target. | Owner |
| 2026-11-24 | Danger text uses `#BE123C` and decorative gray stays off informational text, because the reference pairs measure below AA. | Measured |
