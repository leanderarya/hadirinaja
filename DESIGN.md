---
name: "HadirinAja Backoffice · Nexus"
description: "Design system for the HadirinAja management backoffice, adapted from the Nexus B2B analytics reference."
version: "1.0.0"
status: "Proposed"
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
| `text-lead` | Card and panel titles (pen h3) | 15 / 1.4 / 500 |
| `text-body` | Nav, table cells, controls, paragraphs | 13 / 1.5 / 400 |
| `text-label` | Buttons, field labels, helper text | 12 / 1.5 / 500 |
| `text-caption` | Secondary metadata under a name (muted) | 11 / 1.4 / 400 |
| `text-overline` | Nav groups, section labels (pen caption-xs) | 11 / 1.4 / 600 / 0.05em, uppercase |

Table heads are the one exception at 10px with `0.06em` tracking, built into
`TableHead`.

## 5. Layout and components

### Shell

- Breakpoints: `xl` (≥1280) full 240px sidebar; `lg` (1024–1279) 100px icon
  rail with a "Menu lengkap" drawer; below `lg` a 64px top bar with a menu
  drawer and, below `md`, the 80px bottom dock plus safe area. Page content
  keeps bottom padding so the dock never covers a primary action.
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
| Button `default`, inputs, selects, date input | 36px | 8px | 12–13px / 500 |
| Button `sm`, compact filters, card header controls | 32px | 7px | 12px / 500 |
| Button `lg`, `xl` | 40px | 8px | 13px / 500 |
| Icon button `icon` / `icon-sm` | 36px / 32px | 8px / 7px | 16px / 14px icon |
| Input, search | 36px (`sm` 32, `lg` 40) | 8px | 13px, canvas fill, primary border on focus |
| Native select, select | 36px (`sm` 32, `lg` 40) | 8px (`sm` 7px) | 12px / 500 |
| Badge, status chip | auto, 2px × 8px padding | 6px | 11px / 600 |
| Tabs (segmented) | 32px track, 28px items | 8px / 6px | 12px / 500 |

All single-row form controls share one height scale — default 36px, `sm` 32px,
`lg` 40px — so an input, select, date input and default button align on one
row. Compact toolbars and filter rows use `sm`.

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
| 2026-11-24 | Propose Nexus as the backoffice design system and redesign the backoffice to match the reference. Supersede of the "Dashboard 3 treatment" in `docs/backoffice-dashboard3-coverage.md` is pending Batch 2 approval. | Owner |
| 2026-11-24 | Scope the theme to the backoffice; employee and kiosk keep the default tokens. | Owner |
| 2026-11-24 | Use the reference control sizes (28–36px), replacing the 44px backoffice target. | Owner |
| 2026-11-24 | Danger text uses `#BE123C` and decorative gray stays off informational text, because the reference pairs measure below AA. | Measured |
| 2026-11-28 | Unify the Nexus control-height scale (default 36px, `sm` 32px, `lg` 40px) across inputs, selects, date inputs and buttons so same-row controls align. | Owner |

## 10. Pen foundations map (locked 2026-11-24)

Source: `backoffice-hadirinaja.pen`, frame `CXaxv` "Nexus — Design Foundations"
(read-only). After this lock no new tokens are added; app blocks use only the
semantic utilities in §4.

| Pen token | `src/styles.css` (`[data-theme="nexus"]`) | Component target |
| --- | --- | --- |
| `primary` #5347CE | `--primary`, `--ring`, `--brand-500` | Button default, focus ring, active tab underline, selected page |
| `primary-hover` #4338CA | `--primary-hover`, `--brand-600/700` | Button default hover, text on primary-soft |
| `primary-soft` #EEF2FF | `--secondary`, `--brand-50` | Selected row, filter chip, icon tiles |
| chip stroke #C7C2F5 (literal) | `--brand-200` | Filter chip border |
| `bg` #F4F5F8 | `--background`, `--canvas`, `--muted` | Page canvas, table head band, segmented track |
| `surface` #FFFFFF | `--card`, `--popover`, `--surface` | Cards, inputs, dropdowns |
| `surface-subtle` #F9FAFB | `--surface-wash`, `--accent` | Hover, dialog footer |
| `text-primary` #111827 | `--foreground` | Text, dark toast |
| `text-secondary` #6B7280 | `--muted-foreground` | Secondary text, table heads |
| `text-muted` #9CA3AF | `--text-tertiary` | Placeholders, decorative icons, toast description |
| `border` #E6E8EE | `--border`, `--input` | Hairlines |
| hover stroke #D5D9E4 (literal) | `--border-hover` | Outline button and card hover |
| `border-strong` #D1D5DB | `--border-strong` | Switch off track |
| `secondary` / `accent-blue` / `accent-teal` / `accent-teal-soft` | `--chart-2..5` | Charts, avatars, toast action |
| `success-bg` / `success-text` | `--success-soft` / `--success-strong` | Badge success |
| `error-bg` / `error-text` #E11D48 | `--danger-soft` / `--destructive`; text `--danger-strong` #BE123C | Badge destructive, destructive menu items (contrast, §3) |
| pending pill #FFF7E6 (literal) | `--warning-soft` (#FFF4E6) | Badge warning |
| scrim #11182766 | `--owner-drawer-scrim` | Dialog and drawer overlay |
| `font-sans` Inter; pen `font-mono` JetBrains Mono dropped | `--font-sans`; `--font-mono` = `ui-monospace` system stack (decided: no extra font download) | All text; IDs and codes |
| kpi-lg / h1 / h2 / h3 / body / label / caption-xs | `text-display` / `text-title` / `text-subtitle` / `text-lead` / `text-body` / `text-label` / `text-overline` | §4 |
| `space-xs..3xl` 4–32 | Tailwind `1, 2, 3, 4, 5, 6, 8` | Gaps and padding |
| `radius-sm/md/lg/xl` 6/8/12/14 | `--radius-sm/md/lg/xl`, `--ui-radius-*` | Badge / control / swatch / card |
| dialog radius 16 (literal) | `--radius-xl` 14 | Dialog — kept on the token scale |
| shadow card / dropdown | `--shadow-surface` / `--shadow-overlay` | Card / menu, dialog |
| motion 150ms ease-out; drawer 200ms ease-out | `--motion-duration-fast`, `--motion-ease-out`; `--motion-duration-normal` | Hover, focus; drawers |

Component lock (pen value → primitive): Button 32/10px/8r/12px, primary 600
(`ui/button`); Input 36/12px/8r (`ui/input`); search 32px (`ui/input-group`
via `FilterSearch`); Select 32px (`ui/native-select`, `ui/select`); Table head
34px canvas band, rows 48px (`ui/table`, `DataTable`); Card 14r/20px
(`ui/card`); Badge 6r/11px (`ui/badge`); Tabs segmented 32 track/26 items and
underline tabs 13px with 2px primary (`ui/tabs`); Dialog header icon tile,
footer on surface-subtle (`ui/dialog`); Dropdown 10r, items 12px/6r
(`ui/dropdown-menu`); Empty icon tile 40/10r primary-soft (`ui/empty`,
`EmptyState`); Toast dark with teal action (`ui/sonner`, CSS); Skeleton
(`ui/skeleton`); Tooltip, Popover, Sheet, Spinner unchanged except tokens.

## 11. Page blueprints

Every backoffice route uses one of four types. Rules shared by all types:

- Header: `PageHeader` with title, optional count, one-line description, and
  the toolbar (secondary actions, then exactly one primary action).
- Reading details never navigates away: on `xl` a detail panel beside the list
  (pen "Split": list 480px + panel), below `xl` a right `Sheet`, below `md` a
  full-height sheet. Editing always opens a `Dialog` (pen "Edit Dialog").
- Destructive actions sit at the left of the dialog footer or at the bottom of
  an overflow menu in danger text, and always confirm with `AlertDialog`.
- States: loading uses skeletons in place (no layout shift); empty, error and
  no-access use `EmptyState`; failures also raise a toast with `Coba lagi`.
- Mobile: one column; the toolbar wraps under the title; tables scroll
  horizontally inside their card (pen mobile rule); the bottom dock never
  covers the primary action.

### Type A · Dashboard (`/reports`)

Job: Owner and Supervisor see today's attendance health and what needs action.
Skeleton: header with period pill and scope selects in the toolbar → KPI row
(4 `StatCard`, 12-col 3/3/3/3, `sm` 2-col, mobile 1-col) → 7/5 row: status
breakdown chart + approvals queue → 5/7 row: follow-ups + quick links.
States: KPIs show "—" without data.

### Type B · List + action (`/workspace`, `/approvals`, `/reports/attendance`, `/reports/audit`, `/access`)

Job: find a record, read it, act on it. Skeleton: header (count = total) →
`FilterBar` (search, segmented status tabs with counts, filter selects, chips,
clear all) → list as `DataTable` inside a card with `DataTablePagination` →
detail panel/sheet with identity header, underline tabs, facts, and the
record's actions (overflow menu for rare and destructive ones). Bulk actions
appear in the table head only where the API supports them [BELUM PASTI per
route until each API is read].

### Type C · Calendar / matrix (`/scheduling`)

Job: plan staffing for a week and fix gaps. Skeleton: header with week
navigation and outlet select in the toolbar, primary "Tambah shift" → coverage
strip (filled / short per day) → matrix card (shifts × days, ratio cells, gap
state colored with tokens) as the dominant region → day or cell opens the
assignment dialog; one save applies the schedule. Mobile: day list instead of
the matrix.

### Type D · Settings (`/settings`, `/settings/*`)

Job: read the configuration first, change it deliberately. Skeleton: header →
on `/settings` a grouped list of sections (icon tile, title, one-line effect,
chevron) → each settings page shows read-only section cards (label/value
rows) with one "Ubah" per section that opens a dialog; changes that affect
attendance show their effective date and require confirmation.

### Decisions for the pen lock

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-24 | Pen file `backoffice-hadirinaja.pen` (frames `CXaxv`, `U84nK`, `inJ4z`, `U4ITk`, `iW02y`) is the design source; tokens locked in §10. | Owner |
| 2026-11-24 | Controls keep pen sizes (28–36px) with no 44px hit-area expansion; brief §7's 44px rule does not apply to the backoffice. | Owner |
| 2026-11-24 | Tablet `lg` uses the 100px rail from the brief, not the pen's drawer-only tablet; the drawer stays for "Menu lengkap". | Brief over pen |
| 2026-11-24 | Card titles follow pen Foundations h3 (15px), not the 14px used inside the pen's Payment frame. | Foundations over reference |
| 2026-11-24 | Read = detail panel/sheet, edit = dialog, so the pen's split view and edit dialog form one rule. | Design |

## 12. Batch 0 scope and related branches

Batch 0 on `feat/backoffice-redesign-b0` is frontend-only: Nexus tokens, shell,
the four shared blocks (`PageHeader`, `FilterBar`, `DataTable`, `EmptyState`),
the UI kit and the offline previews (`/dev-backoffice-preview`,
`/dev-backoffice-jadwal`, `/dev-scheduling-preview`,
`/dev-backoffice-approvals`). Production routes stay at BASE `643cf6d` until
their batch rebuilds them.

- Planner backend (outlet shift pattern and save-changes API, 15 files under
  `backend/`) lives on `feat/planner-pattern-api` (commit `a737fa4`, from
  BASE). Its S3 and provisioning feature tests need the isolated disposable
  runner and have not run.
- Moved to the Batch 1 list: `attendance-outcome-chart`,
  `outlet-day-assignment`, `backoffice-overview-composition` and
  `backoffice-overview-columns`; recover them from `feat/backoffice-p0`.
- Known fixture state in the disposable P0 database (3310): three
  `attendance_review` cases created on 2026-11-24 17:04:16 WIB when
  `/approvals` called `POST /management/attendance/reviews/discover`. They
  are kept as fixture data and not deleted. Review the Approvals UI through
  `/dev-backoffice-approvals`, which sends no requests.
