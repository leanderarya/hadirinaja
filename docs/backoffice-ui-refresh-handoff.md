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

## Offline review preview

`/dev-backoffice-preview` (DEV only, `notFound()` in production) renders the real
reports overview component against sample data, so the shell, sidebar, metric
cards, chart and page states can be reviewed without an API or a session.

- `src/lib/offline-backoffice-api.ts` stubs `fetch` for `/api/v1` only and
  returns clearly labelled sample payloads; any other URL falls through to the
  real fetch.
- The strip in the bottom corner switches states: Terisi, Kosong, Memuat, Gagal.
  Each switch remounts the page so it refetches against the new state.
- Verified in a fresh browser context: the page renders with zero `/api/v1`
  network requests and zero page errors; all four states switch correctly.

It proves layout, states and interaction. It does not prove real data, real
roles or live API behavior.

## Local environment

The approved disposable environment is the source of truth for authenticated
review. Its runtime lives outside git:

```sh
# start or stop everything: MySQL 3310, API 8010, Vite 3010, loopback only
~/Development/hadirinaja-runtime/p0-planner-uat/start-p0-planner-uat.sh
~/Development/hadirinaja-runtime/p0-planner-uat/stop-p0-planner-uat.sh
```

- MySQL root moved to `p0-planner-uat/mysql-root` so a machine restart cannot
  wipe it again. `state.json` and both scripts follow that root; their guards
  still refuse any unexpected root, datadir, socket, port, schema or user.
- The old `/tmp/hadirinaja-p0-uat.*` root is gone. Never change `DB_PORT` away
  from 3310: the other MySQL instances belong to different environments.
- Fixtures come from the guarded command
  `backend/app/Console/Commands/ProvisionP0PlannerUat.php`
  (`--confirm-write`, dry-run by default). It refuses anything but `local`,
  `127.0.0.1`, port 3310, schema `hadirinaja_p0_uat`, user `hadirinaja_p0_app`,
  and refuses when a tenant already exists. It never prints the Owner password.
- Owner login: `owner@p0-planner-uat.example.test`, password in
  `p0-planner-uat/owner-password`. Login field is `identifier`, and the browser
  origin must be `http://127.0.0.1:3010` for the session middleware to engage.
- The current fixture has no attendance, so the reports overview honestly shows
  zero attendance, 0% rate and "Belum ada hasil kehadiran: 18". That is the
  fixture, not a defect.

When the API is down, every `/api/v1` call fails, the session cannot load, the
sidebar is not rendered and `/reports` shows "Laporan belum tersedia". That is
the environment, not a layout regression. The offline preview is unaffected.

Open gap: the two guard feature tests
(`backend/tests/Feature/P0PlannerUatProvisioningTest.php`) cannot run yet. They
require an isolated disposable runner database
(`HADIRINAJA_TEST_DISPOSABLE_*` plus a `p2d_runner_<12 hex>` user), which does
not exist here, and the DB isolation guard must not be bypassed. The unit test
`backend/tests/Unit/ProvisionP0PlannerUatTest.php` passed 4/4 and covers the
refusal rules directly.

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

## Verification snapshot

At `e1bcea8`: Node 24 `bun run typecheck`, `bun run build`, Biome on the changed
files, and the focused Vitest suites all pass.

The whole frontend suite passes **serially**: `vitest run --no-file-parallelism`
reports 59 files and 384 tests passed. Run with default file parallelism on this
machine it times out a handful of tests across unrelated files. Those are load
timeouts, not regressions, so use the serial run as the trustworthy gate and
re-check a timed-out file focused before calling it a break.

Scheduling dialogs: pass the trigger element explicitly through the action event
(`detail.opener`) and restore focus from it after close. Capturing
`document.activeElement` at event time, or relying on the dialog's own
`finalFocus`, did not restore focus on the Escape path.

These are DOM and build results plus browser measurements made during review;
they are not a substitute for the Owner looking at the screen.
