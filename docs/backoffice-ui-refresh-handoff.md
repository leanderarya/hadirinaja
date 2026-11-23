# Backoffice UI refresh - handoff

Status: paused on 24 Nov 2026 after the `/reports` interactivity pass. Worktree
`hadirinaja-wt/backoffice-p0`, branch `feat/backoffice-p0`, clean at `54f2ab0`.
Nothing is pushed, merged or deployed.

## What shipped on this branch

- Dashboard 3 surface adoption across management screens - see
  [backoffice-dashboard3-coverage.md](backoffice-dashboard3-coverage.md).
- Sidebar with brand header, scrolling nav and an anchored account section.
- `/reports` overview refresh: KPI cards with real-ratio progress rings and
  direct actions, a status chart with a count/percentage control, and a visible
  approvals list with status dots and a `Buka Persetujuan` action.
- Report reads overlap filter options and the report GET after the unchanged
  authorization check - see [backoffice-performance.md](backoffice-performance.md).

## Local environment

The frontend expects the API on the port from `VITE_DEV_API_PROXY_TARGET`
(currently `http://127.0.0.1:8010`, matching `backend/.env` `APP_URL`).

```sh
# API (must run for any authenticated management screen)
cd ~/Development/hadirinaja-wt/backoffice-p0/backend
php83 artisan serve --host=127.0.0.1 --port=8010

# Frontend preview
cd ~/Development/hadirinaja-wt/backoffice-p0
PATH="/opt/homebrew/opt/node@24/bin:$PATH" bun run dev
```

When the API is down, every `/api/v1` call fails, the session cannot load, the
sidebar is not rendered and `/reports` shows "Laporan belum tersedia". That is
the environment, not a layout regression.

## Open for the next session

1. **Offline/error shell (design).** With no readable session,
   `ManagementSidebar` returns `null` and the page shows a bare alert, which
   reads as a broken UI. Keep the shell mounted and show a reconnect state with
   retry.
2. **`/reports` hierarchy (better-interface finding 4).** Heading, scope banner
   and filter bar stack before the first metric. Merge the scope into the
   heading and keep one compact toolbar row.
3. **Visual verification with real data.** Populated, empty and error states on
   `/reports`, the keyboard walk through the date popover, 320 px and 200% zoom,
   RTL and measured contrast are all unverified. The earlier authenticated
   browser pass was stopped after operational rows appeared in an agent trace;
   use synthetic fixtures or the Owner driving the page directly.
4. **Status row to filtered report (optional).** Linking a chart row to
   `/reports/attendance` filtered by that status needs search-param support on
   that route; not implemented.
5. **Screen-by-screen UI/UX pass.** Only `/reports` received the interactivity
   refresh. Scheduling, approvals, access, settings and the remaining reports
   still hold the first-pass surface treatment.

## Verification snapshot at `54f2ab0`

Node 24: `bun run typecheck`, `bun run build` and the focused Vitest suites
(report routes, chart, r2c components, scheduling context) passed. Biome is
clean on the changed files. These are DOM and build results; they are not
visual or keyboard evidence.
