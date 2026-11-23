# Backoffice frontend performance

## Baseline snapshot

This is a qualified read-only baseline from the existing production output in
`.output`, not a fresh build. No browser session or authenticated request was
used. The output files were timestamped 2026-11-24 00:07; their exact source
snapshot is unknown, so these numbers are useful as a starting point, not as
proof of current-source behavior.

Environment checked: Node `v24.22.1` at
`/opt/homebrew/Cellar/node@24/24.22.1/bin/node`. Worktree HEAD:
`fa1982ec73cc6b7fcb2303e6ba0ecc314728d568`. The route/root/UI source diff
digest at measurement time was
`514a191fd213179001094217ec080029046c56a3ea30315d38ef99199cafe06a`.

### Initial JavaScript graph estimates

The route manifest lists `preloads` for `__root__` and each matching route.
The table counts unique listed JS files and sums their byte length and
per-file gzip size. It excludes HTML, CSS, fonts, API responses, HTTP headers,
and browser cache effects. These are build-graph estimates, not observed
network requests; direct loads and navigation may differ.

| Route | JS files | Raw bytes | Gzip bytes |
| --- | ---: | ---: | ---: |
| `/scheduling` | 67 | 1,041,719 | 338,678 |
| `/workspace` | 50 | 757,962 | 249,458 |
| `/reports/` | 46 | 720,033 | 237,149 |
| `/reports/attendance` | 46 | 730,403 | 239,103 |
| `/reports/audit` | 46 | 725,456 | 238,016 |

The shared root graph accounts for 43 JS files in this snapshot. `/scheduling`
adds 24 route-specific files; `/workspace` adds 7; each reports leaf adds 3.
This graph includes chunks required by the route manifest even if the
corresponding UI is not currently visible. It does not assert that every
browser fetch was uncached or transferred over the network.

The root source imports TanStack Devtools, but a string search of emitted
client JS found no `TanStackDevtools`, `tanstack`, or `devtools` marker. The
existing client assets therefore do not demonstrate a shipped devtools cost;
do not remove or change that import based on source inspection alone.

### Reproduction against this output

Run from the worktree with Node 24:

```sh
PATH="/opt/homebrew/opt/node@24/bin:$PATH" node --version
```

The following command reads the existing Nitro manifest and assets only:

```sh
PATH="/opt/homebrew/opt/node@24/bin:$PATH" node --input-type=module -e '
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
const { tsrStartManifest } = await import(
  "./.output/server/_tanstack-start-manifest_v-1lf1fkC2.mjs"
);
const manifest = tsrStartManifest();
const routes = {
  "/scheduling": ["__root__", "/scheduling"],
  "/workspace": ["__root__", "/workspace"],
  "/reports/": ["__root__", "/reports", "/reports/"],
  "/reports/attendance": ["__root__", "/reports", "/reports/attendance"],
  "/reports/audit": ["__root__", "/reports", "/reports/audit"],
};
for (const [route, ids] of Object.entries(routes)) {
  const assets = [...new Set(ids.flatMap(id => manifest.routes[id]?.preloads ?? []))];
  let raw = 0, gzip = 0;
  for (const asset of assets) {
    const bytes = await readFile(`.output/public${asset}`);
    raw += bytes.length;
    gzip += gzipSync(bytes).length;
  }
  console.log(`${route}: ${assets.length} JS, ${raw} raw bytes, ${gzip} gzip bytes`);
}'
```

## Matched scheduling experiment (not retained)

Two isolated Node 24 production builds used the same tracked build inputs except
for `src/routes/-scheduling-page.tsx`; the per-file SHA-256 manifests are
`/private/var/folders/2l/nc02xv6j5td_k715y6np49vc0000gn/T/opencode/backoffice-p0-perf-source-baseline-20261124.txt`
and
`/private/var/folders/2l/nc02xv6j5td_k715y6np49vc0000gn/T/opencode/backoffice-p0-perf-source-final-policy-only-20261124.txt`.
The isolated outputs are under
`/private/var/folders/2l/nc02xv6j5td_k715y6np49vc0000gn/T/opencode/backoffice-p0-perf-baseline-frozen-20261124/output`
and
`/private/var/folders/2l/nc02xv6j5td_k715y6np49vc0000gn/T/opencode/backoffice-p0-perf-final-policy-only-20261124/output`.
Both builds completed with Node `v24.22.1`, Bun `1.3.14`, and Vite `8.3.6`.

| Route graph | Baseline JS / raw / gzip | Experiment JS / raw / gzip | Gzip change |
| --- | ---: | ---: | ---: |
| `/scheduling` | 67 / 1,041,868 / 338,684 | 71 / 1,002,079 / 326,838 | -11,846 |
| shared root | 44 / 708,154 / 232,735 | 51 / 710,748 / 236,412 | +3,677 |
| `/workspace` | 50 / 758,144 / 249,479 | 57 / 760,874 / 253,195 | +3,716 |
| `/reports/` | 46 / 720,182 / 237,159 | 53 / 722,841 / 240,856 | +3,697 |
| `/reports/attendance` | 46 / 730,552 / 239,112 | 53 / 733,211 / 242,804 | +3,692 |
| `/reports/audit` | 46 / 725,605 / 238,026 | 53 / 728,259 / 241,719 | +3,693 |
| direct `/settings/attendance-policy` | 67 / 1,041,958 / 338,755 | 71 / 1,002,169 / 326,909 initially | -11,846 initially |

On direct policy entry, the deferred policy component subsequently loads four
additional JS assets totaling 46,661 raw / 18,158 gzip bytes. Thus its
eventual gzip total is 345,067 bytes, 6,312 bytes above baseline. The default
scheduling saving came with more listed assets and regressions in the shared
root and control routes. The coordinator rejected this experiment, so its lazy
imports and temporary Vite isolation changes were removed. These measurements
are evidence for that decision, not shipped performance claims.

## Report request sequencing

For `/reports/`, `/reports/attendance`, and `/reports/audit`, the page still
waits for `/auth/me` and the existing management-role check before issuing
report-data requests. When filter options are not cached in component state,
the filter-options GET and route's report GET now start concurrently. The cold
path therefore has two dependent request stages (`/auth/me`, then both data
GETs together) instead of three serial stages, with the same three requests.
When options are already present, only the report GET is made. No cache or
duplicate-request behavior was added.

This sequencing was verified with synthetic deferred-filter tests, not browser
network timing or real API requests:

```sh
PATH="/opt/homebrew/opt/node@24/bin:$PATH" bun run test \
  src/routes/-backoffice-reports-states.test.tsx
```

The tests hold `/auth/me` unresolved and assert it is the only request; after
resolving an authorized session, both route-specific data GETs start while the
filters promise is still unresolved. They also assert that no browser `fetch`
occurs. These checks cover all three routes. UI behavior and actual network
latency were not measured. `ApiError` handling for 401/419 still triggers the existing
`/login?expired=1` redirect; other failures retain the route's existing error
copy and retry path.

## Build isolation

The matched experiment used temporary, environment-gated Vite/Nitro output,
build, Vite cache, and TanStack router-cache locations. The benchmark-only
`vite.config.ts` changes were removed afterward. Existing shared `.output` was
not used as the destination. The route-graph measurements above are from the
completed isolated builds; report sequencing has no new build-size claim.
