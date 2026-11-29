# Backoffice UI/UX redesign - session handoff

Read this together with `AGENTS.md`. This file is the single entry point for a
redesign session: current state, what is already approved, how to run and review
it, and what is still open.

Status: paused on 24 Nov 2026. Worktree `hadirinaja-wt/backoffice-p0`, branch
`feat/backoffice-p0`, clean at `aef3719`. Everything is local. Nothing is
pushed, merged or deployed.

> **2026-11-24: a visual replacement is proposed in [`DESIGN.md`](../DESIGN.md) (status Proposed, supersede pending Batch 2 approval).** The
> Owner is evaluating the Nexus design system for a total backoffice redesign.
> Once approved, its tokens, sizes (28–36px controls instead of 44px) and
> layout rules will replace the visual rules in §1 and §3 below. Until then
> §1 and §3 stand. Behaviour in §1 (dialog flows, one save, no publish step,
> toast with `Coba lagi`) holds either way.

## 1. What is already approved (do not re-litigate)

These were reviewed and accepted by the Owner. A redesign may refine them, but
changing them needs a new decision, not a silent replacement.

**Shell and sidebar**
- Sidebar: brand at the top, role-aware navigation that scrolls on its own, and
  the account block pinned at the bottom with name, role and logout.
- Management surfaces follow the Dashboard 3 treatment: card radius and
  `shadow-sm`, 44px table headers, 76px rows, 13px/600 labels, 24px values with
  `-0.6px` tracking. Full mapping: [backoffice-dashboard3-coverage.md](backoffice-dashboard3-coverage.md).
- Failures surface as a sonner toast with a `Coba lagi` action. A failed read
  keeps the normal layout instead of replacing it with an alert block.

**Reports (`/reports`, `/reports/attendance`, `/reports/audit`)**
- Four proportional KPI cards with real-ratio rings, no action buttons inside
  the cards.
- Status chart: compact single-line rows, `Jumlah`/`Persentase` switch, every
  status listed including zeros.
- Approvals list with status dots, a count, a status badge and a
  `Buka Persetujuan` action.
- Filter bar without helper copy and without a refresh button. No scope banner,
  no details disclosure. Quick access is a 2x2 tile grid.
- No notification section on the scheduling page. No text tab row; the policy,
  template and calendar views are reached through compact icon buttons.

**Scheduling (`/scheduling`)**
- Week context first: seven day rows stay visible; assignment is edited in a
  centred dialog that preselects the day and shift.
- Second layout option: a week matrix with shifts as rows and days as columns.
  Cells show the ratio only (`0/2`); no `kurang N` suffix in the matrix. The day
  list still reads `0 dari 2, kurang 2`.
- Toolbar is the grouped strip (layout B): week, filters and actions separated by
  hairlines, one outlet value, an icon-only week date trigger, and one
  `Tambah shift` control beside the three-dot menu.
- One pencil per editable object. Delete lives inside the same modal with a
  confirmation step. One save applies the schedule; no separate publish step for
  the user.

## 2. Run it and review it

The approved disposable environment is what an authenticated review runs
against. It lives outside git:

```sh
~/Development/hadirinaja-runtime/p0-planner-uat/start-p0-planner-uat.sh
~/Development/hadirinaja-runtime/p0-planner-uat/stop-p0-planner-uat.sh
```

- MySQL **3310**, API **8010**, Vite **3010**, loopback only.
- Never change `DB_PORT` away from 3310. Other MySQL instances belong to other
  environments (pilot, UAT, older clones) and must stay untouched.
- Owner login: `owner@p0-planner-uat.example.test`, password in
  `p0-planner-uat/owner-password`. The login field is `identifier`, and the
  browser origin must be `http://127.0.0.1:3010` for the session middleware.
- Fixtures come from the guarded command
  `backend/app/Console/Commands/ProvisionP0PlannerUat.php`: dry-run by default,
  refuses anything but `local`/`127.0.0.1`/3310/`hadirinaja_p0_uat`/
  `hadirinaja_p0_app`, refuses when a tenant already exists, never prints the
  password.
- The current fixture has no attendance data, so the reports overview honestly
  shows 0% and "Belum ada hasil kehadiran: 18". That is the fixture, not a bug.

**Offline preview surfaces** (DEV only, `notFound()` in production, no API calls,
no session needed):

| Route | Covers |
| --- | --- |
| `/dev-backoffice-preview` | Reports overview with the shell and sidebar |
| `/dev-scheduling-preview` | Scheduling toolbar, week board, matrix and dialogs |

Both render the **real components** against a fetch stub
(`src/lib/offline-backoffice-api.ts`) and share a state strip: Terisi, Kosong,
Memuat, Gagal. Use them for design review; they are the fastest loop.

## 3. Design system you must use

- Tokens and semantic utilities: `src/styles.css` (`--primary`, `--brand-*`,
  `--success/-warning/-info/-danger-*`, `--radius-*`, `--shadow-*`,
  `text-title`, `text-subtitle`, `text-lead`, `text-body`, `text-label`,
  `text-caption`, `text-mono`).
- Components: the shadcn primitives already in `src/components/ui`. Compose them;
  do not introduce a parallel set.
- Surface reference: `/dashboard-3` is the visual benchmark the Owner approved.
  Compare measurements, not impressions.
- Rules: no new palette, radius, shadow or type scale; no invented statistics or
  people; sample data is labelled as such; 44px targets; visible focus; Escape
  closes dialogs and focus returns to the trigger.

## 4. Process rules for this session

- Follow `AGENTS.md`. One objective per task with a measurable end state.
- UI additions or significant component changes update `/ui-kit`
  (`src/components/ui-kit/catalog.ts` plus a demo in the matching section that
  imports the real component).
- Tests encode behaviour. Rewrite a stale expectation when the product changed on
  purpose; never weaken an assertion to get green.
- Gate: `bun run typecheck`, focused Vitest for touched files, Biome on changed
  files, `bun run build`. For the whole frontend suite use the serial run:
  `vitest run --no-file-parallelism` (59 files, 384 tests at `aef3719`).
- Node 24 for tooling: `PATH="/opt/homebrew/opt/node@24/bin:$PATH"`.
- Do not touch other environments, the frozen folders, or the disposable database
  identity. No push, merge, tag or deploy without explicit Owner approval.

## 5. Open work for a redesign session

1. **Offline/error shell.** With no readable session the sidebar disappears and
   the page shows a bare message, which reads as a broken UI. Keep the shell and
   show a reconnect state with retry.
2. **`/reports` hierarchy.** Heading, scope banner and filter bar still stack
   before the first metric. Merge the scope into the heading and keep one compact
   toolbar row.
3. **Screens still on the first pass:** `/approvals`, `/access`, `/settings`
   (organization, attendance policy, shift templates, outlet calendar, kiosk
   devices). Each needs the same treatment this work gave reports and scheduling.
4. **Verification gaps:** 320px, 200% zoom, RTL, measured contrast, and a real
   VoiceOver pass are all unverified. Authenticated browser automation was
   stopped once after operational rows appeared in an agent trace, so prefer the
   offline previews or the Owner driving the page.
5. **Optional:** link a status row to `/reports/attendance` filtered by that
   status; it needs search-param support on that route.

## 6. Known gotchas

- **Dialog focus.** Pass the trigger element explicitly through the action event
  (`detail.opener`) and restore focus from it after close. Reading
  `document.activeElement` at event time, or relying on the dialog's own
  `finalFocus`, did not restore focus on the Escape path.
- **Parallel suite timeouts.** The full suite under default file parallelism
  times out a handful of tests across unrelated files on this machine. They pass
  focused; the serial run is the trustworthy gate.
- **Environment restarts.** A machine restart once wiped `/tmp` and destroyed the
  disposable database; the root now lives under the runtime folder. After a
  restart, check the start script and `api/v1/health` before assuming a UI bug.
- **API down.** Every `/api/v1` call fails, the session cannot load, the sidebar
  is not rendered and `/reports` says "Laporan belum tersedia". That is the
  environment, not a layout regression. Offline previews are unaffected.
- **Feature-test runner gap.** The two guard tests in
  `backend/tests/Feature/P0PlannerUatProvisioningTest.php` need an isolated
  disposable runner database (`HADIRINAJA_TEST_DISPOSABLE_*`, a `p2d_runner_*`
  user) that does not exist here. Do not bypass the isolation guard. The unit
  test covers the refusal rules and passes.

## 7. Evidence already collected

- `~/Development/hadirinaja-evidence/20261123-backoffice-dashboard3-rollout/` -
  synthetic geometry report plus desktop and mobile screenshots.
- `~/Development/hadirinaja-evidence/20261123-ui-kit-dashboard-3/` - the approved
  reports specimen compared with Dashboard 3, with measurements.
- `docs/backoffice-performance.md` - report request sequencing and the rejected
  scheduling lazy-load experiment, with numbers.

These are DOM, build and browser measurements. They are not a substitute for the
Owner looking at the screen.
