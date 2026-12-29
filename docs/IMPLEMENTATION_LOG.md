# Implementation log

Records after the current-documentation cleanup belong here. The complete earlier
history, including failed checks and incomplete gates, is preserved in the
[2026-11-09 archive](changelog/2026-11-09/docs/IMPLEMENTATION_LOG.md).

## 2026-12-29 — Fix failing checks on PR 55

**Request:** fix GitHub issues. No issues were open; PR 55 had failing checks.

The native albums test now uses the Downloader and Provider checkbox labels. The
fingerprint change-detection test waits before its same-size edit so the coarse
Windows change time can advance; production code is unchanged. The macOS jobs
were cancelled because no hosted runner was acquired, so they have no results.

Passed: the fingerprint tests locally and `git diff --check`. The native albums
spec was not run locally. Full CI on both platforms remains the next gate.

## 2026-12-29 — Keep the Shared list across restarts

**Request:** keep the shared list after the app closes; delete it when the user
switches catalogs; old URLs stop working.

Added `sharing/history.rs`, `SharedLink.active` and ended entries with **Remove
from list** on Shared. Wired catalog restore and app reset to delete history.
Records exclude addresses, passcodes and passwords; thumbnails and names are
unencrypted in app data (ADR 0111). Updated the specification, acceptance checks
and user guide. This supersedes the session-only list in the entry below.

Passed: Rust `sharing` tests (13), clippy, `bindings:check`, typecheck, lint,
SettingsScreen, SharedPage, ShareDialog and MobileSetup tests (52),
`cargo fmt --check` and `git diff --check`. A wider frontend run had 823 passes
and one SettingsScreen failure at about 5 s, which passed on rerun. Not run:
full `npm run check`, build or native restart, restore and reset checks. Those
and both-platform CI remain the next gate.

## 2026-12-29 — Share link flow, access counts and flexible expiry

**Request:** fix the `original.localhost/…` address seen when sharing a photo;
share through a modal with downloader/provider permissions, expiry, password
and an easy link; show access counts on Shared; allow a date or a number of
hours/days, and expiry extension.

Added **Share photo** to the viewer header and blocked the viewer context menu.
`original.localhost` is the in-app image source, not a generated share link; the
WebView menu as its origin is inferred and not reproduced natively. The result
view now shows only the link and any generated passcode. Added Downloader and
Provider labels, hours/days expiry and extension, and per-link open count and
last-open time (`model.rs`, `sharing.rs`, `server.rs`, `gallery.js`, bindings,
ShareDialog, SharedPage, PhotoViewer, `DurationInput`, `duration-ms.ts`). Links
and counts stay session-only per ADR 0110/0111; persistence was not added.

Passed: `npm test -- src/components src/App` (823 tests), Rust `sharing` tests
(13), gallery and login script tests (11), lint, typecheck, `bindings:check`,
`cargo fmt`, Prettier on changed files and `git diff --check`. Not run: full
`npm run check`, build, native desktop or real HTTPS guest checks. Both-platform
CI and the sharing network checks remain the next gate.

## 2026-12-29 — Align private browser Photos page

**Request:** make the web server page match the desktop Photos page.

Aligned the standalone browser header, Photos title, typography, spacing, light/dark
palette and responsive photo grid. The web page remains independent of the desktop
catalog UI and only shows the existing cached previews. Updated the browser login
test, specification, acceptance checks and user guide.

`node --test scripts/tests/online-login.test.mjs` passed (5 tests); Prettier and
`git diff --check` passed. No native browser visual check was run; comparing both
themes and narrow screens remains part of the browser acceptance check.

## 2026-12-19 — Fix Windows desktop test failures

The Windows Foundation job failed in two metadata tests because the select-arrow
assertion still expected a data URI after the switch to a bundled Lucide SVG.
Updated the shared desktop helper to check the SVG URL and load. The Storage
filter also depended solely on native dialog cancellation; aligned its Escape
handler with InspectionDialog and added coverage for focus return, busy state,
nested controls and event propagation. No preservation gates changed.

Focused frontend tests passed (26 cases), as did TypeScript and ESLint. Windows
native desktop tests cannot run on this Linux host; the Windows and macOS CI
gates remain required for the new head.

## 2026-12-19 — Resolve GitHub Actions npm audit failure

**Request:** fix the GitHub workspace errors.

**Finding and change:** the 2026-12-18 Foundation run stopped at `npm audit`
because the lockfile resolved Vite 8.3.5, within the reported critical advisory
range 8.3.0–8.3.6. Updated the Vite and compatible Rolldown dependency
resolutions to Vite 8.4.4 and recorded the current pin in
`docs/DEPENDENCIES.md`. No application behavior or runtime feature gates changed.

**Checks:** `npm update vite --package-lock-only --ignore-scripts` completed and
reported zero vulnerabilities; a separate `npm audit --audit-level=low` also
reported zero vulnerabilities. `git diff --check` and Prettier checks for the
two updated documentation files passed. No application tests were run because
the dependency change only updates the locked build tool graph.

**Limitations and next gate:** the matching Foundation workflow has not been
rerun. The related transport run had Windows pass and macOS canceled; it does
not provide a macOS pass. Require current-head macOS and Windows Foundation and
transport runs before merge.

## 2026-11-09 — Accept settled partial discovery in the page-chrome fixture

**Request:** fix Windows run 42649858582, which timed out in page-chrome setup
before reaching the hover checks. The other 20 desktop specifications passed.

**Cause and scope:** the previous readiness predicate required successful
discovery while allowing partial thumbnails. The generated Windows library's
uploaded status records both jobs as `partial`, each with two invalid-media
errors. Extract the predicate into `photo-controls-ready.mjs`; accept `completed`
or `partial` for discovery and the same online root's exact initial-preview job.
Still reject missing, queued, running, paused, canceled, interrupted, failed or
mismatched preparation. Keep the 45-second setup wait, native cursor fix, exact
control/menu assertions and production/preservation gates. Save a path-free
readiness/root/job receipt on setup success or timeout, using the existing CI
artifact directory. Update developer and acceptance guidance.

**Validation:** the old predicate fails five new regression cases, including
partial discovery. All 15 readiness regressions and nine existing stricter
managed-destination regressions pass with the repository Vitest runner. Replaying
the actual downloaded Windows status returns ready while retaining both partial
states and error counts. A fresh native macOS page-chrome run passes both cases,
both widths and menu geometry, with all 32 generated source files unchanged.
Reuse the instrumented executable from the preceding entry: application,
dependencies and native build inputs are unchanged. Scoped ESLint, JavaScript
syntax, changed-file formatting, documentation links/anchors and whitespace pass.
Artifacts are under ignored `.context/windows-preparation-repair/`.

**Limits and next gate:** no native Windows execution is available locally;
require fresh hosted Windows verification and all four current-head
native/transport checks before merge. Earlier production build/preflight evidence
is reused because no production code, dependencies or build inputs changed.

## 2026-11-09 — Clear native Windows hover before measuring photo controls

**Request:** fix the attached Windows CI failure in the page-chrome selection
specification. The run passed 20 desktop specifications; this specification failed
at the initial resting-opacity check.

**Cause and scope:** the pinned embedded driver's `pointerMove` dispatches DOM
events without moving the OS cursor. Search could have focus while the first
thumbnail remained natively hovered. Use Tauri's native cursor command with
logical window coordinates on Windows, authorized only in the instrumented
`tauri.test.conf.json`. Deliberately establish native hover before asserting the
exact hidden state, and verify hover and DOM focus have actually left. Keep the
existing non-Windows driver setup, exact opacity/geometry assertions and timeouts.
Wait for generated discovery/preparation to settle before measuring tiles;
intentional corrupt fixtures may finish thumbnails as `partial`. Include selection
and menu-position receipts in CI artifacts, and distinguish native hover evidence
from the still-synthetic context-menu event. Update developer/acceptance guidance.
No product behavior, production capability or preservation gate changes.

**Validation:** a browser reproduction fails with driver-style DOM movement and
passes with native pointer movement. An isolated native macOS reproduction of
the old helper fails with the exact CI error: search focused, unchecked tile,
`:hover` true and opacity `1`. Initial universal cursor-warp probes did not
establish WKWebView hover reliably, so native movement is scoped to Windows.
An initial preparation predicate incorrectly required successful thumbnails for
deliberately corrupt fixtures; the final predicate explicitly accepts terminal
`partial` thumbnail outcomes while requiring completed discovery. The final
focused native macOS page-chrome run passes both cases, including both window
widths, menu geometry and the unchanged 32-file generated-source audit.
Instrumented build, 12 release/dependency policy cases, scoped ESLint, script
syntax, formatting, 1,340 local links/images and 60 anchors, production frontend
build and production-exclusion preflight pass. Whitespace checks pass. Artifacts
are under ignored `.context/windows-controls-repair/`; the native executable hash
is `ac9e499b3fc939981dfb82a722aad32e0b3831bc34ff6249c1ae7d949e38ab78`.

**Limits and next gate:** Windows native execution is unavailable on this macOS
host; the Windows-specific cursor/hover path requires fresh hosted CI. Browser
reproduction and the macOS pass are not Windows acceptance. Require all four
current-head native/transport checks before merge; release gates remain open.

## 2026-11-09 — Separate current documentation from previous plans

**Request:** keep documentation for what is built and move previous plans into a
changelog folder.

**Scope:** archive all 200 previous documentation/task files and a copy of the
project README, product and design notes under `docs/changelog/2026-11-09/`, preserving the original
`docs/`/`tasks/` layout, dated evidence, numbered ADRs, requirements and reference
images. Mark archived pages as historical and rebase their repository links.
Replace the main documentation with current capabilities, user/developer guides,
architecture, dependencies, format limits, verification and release status.
Keep the preservation contract's substantive rules. Update README, the agent read
order and replace the historical HTML design prompt with a current-docs pointer;
retain its original text in the snapshot. Historical snapshots are excluded
from automatic formatting; current docs use the normal formatter.

**Decisions:** describe default and experimental builds separately; retain all
unmet preservation/release gates. Remove obsolete roadmap instructions from the
current read order and stale user guidance, including the claim that no online
map provider is configured. Previous reports remain evidence only for their
recorded inputs. No product, permission, dependency or execution gate changes.

**Validation:** repository-wide `npm run format:check` and whitespace pass.
Validate 1,340 local links/images and 60 Markdown anchors across 224 Markdown
files: none are broken. Archive comparison preserves all 203 source-file payloads
(allowing only banners/link rebasing); reference images are byte-identical and
all ten numbered preservation rules are unchanged. Documented npm script names
exist, and default-feature/mutation claims match the code. The HTML is identical
after stripping comments. Application/native suites are not rerun for this
documentation-only change; no new runtime or release evidence is claimed.

**Next gate:** review the documentation diff. Existing application CI and release
requirements remain binding; this cleanup is not new native or release evidence.

## 2026-11-27 — Refresh application and development packages

**Request and scope:** update packages. Refresh exact npm dependencies and all
four development overrides, compatible Rust direct pins, and both lockfiles;
update the dependency inventory and Node setup requirements. Keep the pinned
Rust/npm toolchains, helper manifests, default feature sets and original-file
execution gates. No application logic, catalog migration or real-library test.

**Decisions:** retain TypeScript 6.0.3 for typescript-eslint's declared peer range;
defer incompatible rusqlite and notify release lines. Attempt Chakra 3.38.0,
then retain 3.37.0 after seven failures in existing field-error accessibility and
place-picker reopen/clear checks (652 other cases passed). All 19 affected tests
pass after retaining Chakra; no assertions were weakened. Update jest-dom to 8
with Vitest 5 and jsdom to 31; no optional canvas backend is installed. Align the
Node engine range with jsdom's requirement. The updated Inter package's OFL
matches the shipped notice byte for byte.

**Environment:** initial Rust workspace/preflight attempts fail because this fresh
checkout lacks pinned backup helpers. Python acquisition fails TLS verification,
including with the system CA file. Download the exact manifest archives through
system curl with TLS verification, then prepare and verify them with the existing
size/hash-checking script; both host resources pass. No helper versions or checksums
change. Install cargo-audit 0.22.2 under ignored `.context/package-update/audit`;
the first scan reports a registry-refresh warning because Cargo is absent from
the shell PATH; rerun with the toolchain path set.

**Fresh validation:** clean `npm ci`, lint, strict types, all 109 frontend/test-helper
files (659 tests), all 12 release/dependency-policy tests, IPC bindings check,
production frontend build, production-exclusion/resource preflight and formatting
pass. npm audit reports zero vulnerabilities. The build retains its large-chunk
warning; clean install reports deprecated transitive whatwg-encoding 3.1.1.
Cargo-audit 0.22.2 with a freshly fetched advisory database exits successfully,
with three informational warnings: chrono 0.4.45 unmaintained
(RUSTSEC-2026-0543), proc-macro-error 1.0.4 unmaintained (RUSTSEC-2024-0370)
and glib 0.18.5 unsound iterator implementation (RUSTSEC-2024-0429). These
warnings remain; this refresh does not claim a warning-free dependency graph.

Rust formatting, both Clippy configurations and the complete `npm run rust:check`
matrix pass: 597 workspace tests pass, with 15 opt-in cases ignored as configured.
The separate core feature-enabled command also passes 590 tests with the same
15 ignored cases. No ignored preservation/native acceptance is claimed.
Final `git diff --check` passes.

**Limits and next gate:** no full desktop WebDriver, catalog multi-launch,
transport, Windows-native or packaged-release suite was run here. Require all
four current-head macOS/Windows native and transport CI jobs before merge;
release and original-file execution gates remain closed. Logs are retained under
ignored `.context/package-update/`. No prior test evidence is reused.

## 2026-12-14 — Refresh compatible packages and repair development advisories

**Request and scope:** update packages again, preserving the uncommitted November
refresh. Update npm direct pins, compatible Rust direct pins, both lockfiles,
dependency inventory and development-policy regressions. Keep native helpers,
toolchains, default features and all original-file execution gates unchanged.
The pinned host restic/rclone resources verify before validation.

**Decisions:** update Inter 5.3.2, React Virtual 3.15.0, MapLibre 6.22.0,
jsdom 31.3.0 and compatible lint/build tools; update Serde 1.0.230 (the previous
1.0.229 pin is now yanked), serde_json 1.0.157, Tokio 1.54.2, chrono 0.4.46,
BLAKE3 1.8.9, SHA-256 0.11.3 and cc 1.14.0. Refresh compatible transitives.
Retain the Tauri family: attempted Rust Tauri 2.13.1 conflicts with WebDriver
plugin 1.5.1's GTK 0.18 link dependency versus Tauri's GTK 0.19. Restore
2.12.7/build 2.7.6/dialog 2.8.4 and the matching prior JS API/CLI pins; do not
remove native automation to force resolution. Retain Chakra 3.37.0 based on
November's failures with the still-current 3.38.0 release; this is reused
compatibility evidence, not a new attempted upgrade. TypeScript 7 remains outside
typescript-eslint 8.75.0's peer range. Defer incompatible rusqlite, notify and
windows-sys direct release lines. No application logic or catalog changes.

**Advisories:** the initial npm install reports 15 advisories, including critical
cross-spawn and high ws findings. Update cross-spawn to 7.1.2 and ws to 8.23.2
within compatible transitive ranges. Add a development css-what 8.1.0 override
(BSD-2-Clause) for selector delimiter injection and parser/serializer stack
overflows. Keep glob on its compatible major at 14.0.9; update minimatch 11.0.13
and Puppeteer browsers 3.3.2. Follow the dependency-upgrade skill's staged
compatibility review. New policy tests resolve Cheerio through the actual Tauri
service's WebDriver consumer and exercise scoped, escaped and positional queries,
raw rule rejection and 3,000-level parser/serializer round trips. The raw-rule
regression fails before the override and both new tests pass afterward; no
existing assertions are weakened. The Inter OFL notice is still byte-identical.

**Fresh checks:** final clean `npm ci`, lint, strict types, all 109 frontend/test-helper
files (659 tests), all 14 dependency/release-policy tests, WebDriver CLI help
startup, IPC bindings check, production frontend build and production-exclusion/
resource preflight pass. npm audit reports zero vulnerabilities for the final
locked graph. Formatting and whitespace pass. A formatting invocation overlapping
clean installation briefly fails because Prettier is absent during reinstall;
the final repository-wide formatter check passes after installation. The build
retains the large-chunk warning; whatwg-encoding remains deprecated transitively.
Cargo-audit 0.22.2 freshly scans 508 dependencies against 1,645 advisories and
exits successfully with the same three warnings: chrono 0.4.46 unmaintained
(RUSTSEC-2026-0543), proc-macro-error 1.0.4 unmaintained (RUSTSEC-2024-0370)
and glib 0.18.5 unsound iterators (RUSTSEC-2024-0429). These warnings remain.

Rust formatting, both Clippy configurations and the full feature-enabled workspace
matrix pass: 597 tests pass and 15 opt-in cases remain ignored as configured.
No ignored preservation gate is claimed. Final whitespace checks pass.

**Limits and next gate:** no full desktop WebDriver, catalog multi-launch,
transport, Windows-native or packaged-release suite was executed here. Local
Node 26 checks do not replace the Node 24 CI consumer checks for the new ESM
parser override. Require all four current-head macOS/Windows native and transport
CI jobs before merge. Original-file and release gates stay closed. Logs and
pre-update snapshots are under ignored `.context/package-update-dec14/`.

## 2026-12-15 — Prepare dependency refresh pull request

**Request and scope:** review and commit the complete November/December dependency
refresh and open a pull request from `feat/update-packages` to `main`.
Reuse the recorded December 14 validation because application code, dependencies,
configuration and build inputs are unchanged; only this documentation entry is
added. Fresh changed-document formatting and whitespace checks pass. Both-platform
native/transport CI remains required before merge; no merge or gate change is
part of this request.

## 2026-12-15 — Fix place-search reopen test in Windows CI

**Request and scope:** fix native Windows job 152493222916 from Foundation run
49530495452 on PR #33. The attached log reports one failed PlaceSearch callback
assertion and 658 passing cases. Change only the PlaceSearch test and developer/
acceptance guidance; production code, dependencies, workflows and gates stay put.

**Cause and fix:** reproduce the exact `onChange(null)`/zero-calls failure with
`npm test -- src/components/PlaceSearch/PlaceSearch.test.tsx -t 'clears an existing place'`.
A temporary focus/presence probe confirms the close handler has already returned
focus to the input with `aria-expanded=false`; a second `focus()` emits no event.
`findByRole` resolves the previous popover's exiting button, which is disconnected
before `fireEvent.click`. Wait for closure and disappearance, assert restored
focus, click the input, assert expanded/open state, and select the visible enabled
clear control within the newly open dialog. Require exactly one null callback;
closing/reopening must emit none. Remove temporary diagnostic logging. Keep
animations and timing defaults; add no sleeps or weakened assertions.

**Fresh validation:** the original focused invocation fails with CI's exact
assertion before the correction. Afterward all seven PlaceSearch cases pass,
and the corrected close/reopen/clear case passes 10 consecutive fresh runner
invocations. Strict types, scoped ESLint, changed-file formatting and whitespace
pass; new documentation links resolve to existing files. Probe and runner logs
remain under ignored `.context/ci-place-search/`.

**Limits and next gate:** no native Windows environment or full desktop/transport
suite is run locally for this test-only fix. December 14 package/build/Rust
validation remains applicable to unchanged production/build inputs, separately
from these fresh checks. The previous transports passed, Windows native failed
and macOS native was canceled; those are prior-head results. Require all four
current-head native/transport CI jobs before merge; no preservation or release
gate is waived.

## 2026-12-15 — Guard native Map-to-Photos activation against readiness gaps

**Request and scope:** fix Windows native job 152508115488 in Foundation run 49534777728. The log passes 20 of 21 desktop specs; map-photos times out waiting
for the Map area clear chip. Downloaded Windows evidence shows the Map page still
visible with six loaded photos and an enabled Show in photos button. Production
logic/dependencies stay unchanged; adjust only the handoff fixture, add two helper
regressions, retain map-handoff artifacts in CI, and update verification guidance.

**Diagnosis and bounded evidence:** inspect the pinned embedded driver's click
implementation: its enabled check and DOM activation occur in separate WebView
turns; click does not reject a disabled button. Build an isolated instrumented
executable under `.context/ci-map-photos/target`. The unmodified scenario passes
on local macOS, so the natural Windows failure is not claimed reproduced there.
In an ignored copy of the generated-fixture scenario, insert a controlled one-second
disabled interval after the old enabled wait; the actual old driver path dispatches
no click and reproduces CI's exact 15-second clear-chip timeout. This demonstrates
a readiness-gap mechanism consistent with the Windows evidence, not an observed
Windows disabled-state trace or a proven production defect.

**Fix:** poll a self-contained WebView helper that resolves the current Map action,
checks that it is connected and enabled, and clicks in the same JavaScript turn.
Do not force-enable it, relax readiness, retry a dispatched activation, or change
timeouts. Preserve all explicit scope/search/ordinary-navigation checks, both-width
chip hit geometry and the nine-file source audit. The helper uses synthetic DOM
activation, as the pinned driver does; this is not physical-pointer acceptance.
Upload `.context/map-photos/` receipts/screenshots through the existing CI artifact
step. Temporary fault injection and trace code remain only under ignored context.

**Fresh validation:** with the helper, the same controlled native readiness-gap
scenario passes. The final unmodified native macOS map-photos spec passes in its
own fresh app/fixture session, including both widths, all handoffs and the unchanged
nine-file manifest. All 35 tests across MapScreen, LibraryHeader, App and the two
new handoff regressions pass. Scoped ESLint, script syntax, changed-file formatting
and whitespace pass. After instrumentation, restore the ordinary frontend with
`npm run build`; production-resource/default-feature preflight passes. The build
retains its large-chunk warning. Logs, the downloaded Windows screenshot, local
configuration and fault-injection copies are under `.context/ci-map-photos/`.

**Limits and next gate:** Windows native execution remains unavailable locally;
require fresh hosted Windows validation of this guarded handoff. No full local
desktop/catalog/transport suite or release qualification is claimed. Require all
four current-head native/transport CI jobs before merge; preservation and release
gates stay closed.

## 2026-12-15 — Split Jobs into current work and history

**Request and scope:** add Current Jobs and Past Jobs tabs, move the Recent jobs
accordion content into history, and replace Back with a Generate Thumbnails
library menu. Update JobsPage, its App navigation and component tests, four native
desktop consumers, the user guide, specification, acceptance scope and development
guidance. No backend commands, dependencies or original-file operations change.

**Behavior:** Current Jobs retains queued, running, paused and stopping work and
its controls; Past Jobs retains terminal details, retry actions, library changes,
copy reviews and original-operation recovery review. Use accessible Chakra v3
manual-activation tabs and a portalled keyboard/pointer menu. Opening the menu
starts nothing; choosing an online registered library submits its existing native
thumbnail command by ID. Disable unavailable libraries and duplicate pending
submissions, show native failures, and select Current Jobs after a confirmed start.
The selected Jobs sidebar entry now returns to the preserved workspace with focus,
scroll and selection retained, replacing the removed Back action.

**Fresh validation:** all 25 JobsPage/App component cases pass, as do strict types,
scoped ESLint, changed-file formatting and whitespace checks. React Doctor reports
no findings (93/100). Serial macOS native Foundation, live-library and page-chrome
specs pass (25 cases; three platform-inapplicable cases skipped), including retained
copy review and library-change history. After the final tab styling adjustment,
rebuild the isolated instrumented executable and pass the native Jobs spec again:
both window widths, heading focus, both tabs, keyboard library choice, a newly
created thumbnail job, gallery restoration and the unchanged generated-source
manifest. Inspect its final screenshot. Consumer results precede only the final
tab spacing/border adjustment. Restore the ordinary production frontend with
`npm run build` and pass `npm run release:check`; the existing large-chunk warning
remains. Logs and local runner configs are under ignored
`.context/jobs-redesign/`; screenshots are under `.context/screenshots/`.

**Evidence limits:** an initial accidental overlap of two native runners produced
timeouts/duplicate headings; discard those runs, stop the owned processes and use
the subsequent serial runs above. Tests use disposable generated media only.
Windows native execution and the complete desktop/transport suites are not run
locally for this UI change. Require current-head CI on both target platforms before
merge; preservation and packaged-release gates remain closed.

## 2026-12-15 — Make the Jobs tabs flush and outlined

**Request and change:** remove “Follow background work and review recent outcomes,”
place the tab bar directly below the Jobs header without outer padding, and add
an outline stroke. JobsPage now uses two equal-width tabs, a semantic control
border and a centre divider. Keep job-content spacing inside the panels. Update
the user guide, specification and acceptance criteria to match.

**Validation:** 25 JobsPage/App component cases, strict types and scoped ESLint
pass. React Doctor reports no findings (93/100). Rebuild the isolated instrumented
app and pass the focused macOS native Jobs spec, including both window sizes,
thumbnail menu/job creation, retained gallery context and generated-source audit;
inspect the screenshots. Restore the production frontend with `npm run build`
and pass `npm run release:check`; the existing large-chunk warning remains.
Changed-file formatting and `git diff --check` pass. Logs are under ignored
`.context/jobs-redesign/layout-refinement-*`; screenshots are under
`.context/screenshots/`. Earlier native consumer checks are prior-change evidence,
not fresh runs. Windows/full-suite CI and existing release gates remain pending.

One final native attempt logged a driver initialization error and timed out
waiting for generated gallery assets after registration. A fresh serial runner on
a separate local port passed unchanged. Preserve the failed runner logs as
`layout-refinement-driver-startup*`; no production cause is established or claimed.

## 2026-12-15 — Use compact Jobs tabs with a bottom border

**Request and change:** remove the Jobs tabs' vertical outlines and stop expanding
both tabs across the page. JobsPage now sizes each tab to its label and horizontal
spacing, removes the outer top/side borders and centre divider, and keeps the row's
bottom border and selected-tab underline. Update the user guide, specification and
acceptance criteria. Navigation and job behavior stay unchanged.

**Validation:** all 25 JobsPage/App component cases, strict types, scoped ESLint,
production frontend build, changed-file formatting and `git diff --check` pass.
React Doctor reports no findings (93/100). The build retains its existing chunk-size
warning. Logs are under ignored `.context/jobs-redesign/compact-tabs-*`. No fresh
native or Windows checks are claimed for this CSS-only refinement; previous native
screenshots and outcomes predate it. Both-platform CI and release gates still apply.

## 2026-12-16 — Unblock CI's semver security audit

**Request and cause:** fix Windows native job 153383714886. The attached log fails
`npm audit --audit-level=low` on newly published GHSA-rfgr-cjwv-66j6, before any
application build or native scenario. Reproduce the same moderate advisory locally.
Babel core and compilation-target helpers resolve vulnerable semver 6.3.1; the
shared WebdriverIO/TypeScript-ESLint copy resolves vulnerable 7.8.5.

**Change:** refresh only those three lock entries to upstream-patched 6.3.2 and
7.8.6, including registry integrity hashes. These satisfy the existing ^6.3.1,
^7.7.4 and ^7.7.3 consumer ranges. No new overrides, direct declarations, native
resources or workflow exceptions are needed. Update the dependency inventory.
Add a dependency-policy regression resolving the four actual consumer paths:
reject long hostile v/= prefixes in disposable child processes, retain normal
Node/TypeScript range and prerelease semantics, and bound a regression at ten
seconds per child. Before reinstalling, the old Babel copy times out in that
regression; after installing the patched graph all four consumer paths pass.

**Fresh checks:** `npm ci` succeeds; `npm audit --audit-level=low` reports zero
vulnerabilities, and `npm ls semver --all` confirms the patched consumer graph.
All 663 frontend cases across 110 files and all 15 release/dependency policy cases
pass. Full ESLint, strict types/production frontend build, production resource and
default-feature preflight, changed-file Prettier and `git diff --check` pass.
The existing build chunk-size and deprecated whatwg-encoding installation warnings
remain. Logs are under ignored `.context/ci-semver/`.

**Limits and next gate:** fresh checks run on local macOS with Node 26.3.1 and npm
11.16.0. No Windows/native desktop, Rust or transport suite is run for this
transitive JavaScript tooling patch. Prior native results are separate evidence;
require fresh current-head native and transport CI on both target platforms before
merge. Preservation and packaged-release gates remain closed.

## 2026-12-16 — Replace native blue viewer buttons with neutral controls

**Request and change:** match the marked Edit, close and previous/next controls in
an attached viewer screenshot to the app's neutral buttons. PhotoViewer had
unstyled Chakra buttons, leaving their surfaces to native WebKit rendering.
Use the shared Button wrapper for Edit, navigation retry and filmstrip actions;
restore the registered neutral recipe and disable native appearance on the three
icon controls. Use button action types and retain disabled Edit and boundary
navigation states. Set the bottom toolbar buttons' foreground to the theme token
and remove native appearance so its icons remain readable in dark mode. Keep
existing focus rings. Update the specification, user guide and acceptance mapping.

**Fresh checks:** all nine PhotoViewer component cases, strict types, scoped
ESLint and React Doctor (93/100, no findings) pass. Rebuild the isolated native test
executable and pass an ignored copy of the existing generated viewer-controls
scenario with additional visual checks: light/dark theme classes at 1180×780 and
660×560, neutral surface/foreground comparisons against theme tokens, bottom
control visibility/hit targets, expected-error acknowledgement, unexpected-error
retention and the unchanged generated-source audit. Inspect both theme screenshots.
The local copy only adds observations, theme-class selection and ready/focused
fixture-picker activation; production tests and their error assertions stay intact.
Restore the ordinary frontend with `npm run build` and pass `npm run release:check`.
Changed-file formatting and `git diff --check` pass; the existing chunk-size warning
remains. Logs, local probe/config and screenshots are under `.context/viewer-neutral/`.

**Limits:** the first local native attempt times out at fixture folder selection
before opening the viewer; preserve its log and use the subsequent fresh passing
sessions with ready/focused fixture activation. No production picker cause is
established. Theme-class rendering checks do not requalify OS preference persistence.
Windows/full desktop and transport CI are not run locally; current-head checks on
both target platforms and all preservation/release gates remain required.

## 2026-12-16 — Show a minimap while zoomed

**Request and scope:** replace the visible zoom percentage and “of fit” readout
with a photo minimap. `PhotoViewer`, its private `PhotoMinimap`, `ViewerControls`
and `viewerMotion` use the loaded image, bound scrolling to the zoomed frame and
track the viewport without another image request. Support click, drag and keyboard
panning; keep the slider value accessible. Update viewer/motion tests, Foundation
and viewer-controls desktop checks, the guide, capabilities and acceptance table.

**Validation:** initial helper downloads failed TLS verification; system Python
with the Homebrew CA bundle succeeded with pinned hashes verified. Corrected
lint/format findings and a native compact-layout failure (button border and Next
overlap). All 18 focused Vitest cases, types, lint, changed-file Prettier, whitespace
and changed-scope React Doctor pass. The rebuilt macOS viewer-controls spec passes
with generated fixtures and source verification. WDIO logged hook and session
shutdown errors despite the passing spec. Restored the production frontend build
(chunk-size warning); release preflight passes.

**Next gate:** full Foundation, Windows and current-head native/transport CI remain
pending. No original-file operations or release gates changed.

## 2026-12-16 — Sync the update-packages workspace

Fast-forwarded to `5346ab6` and restored the uncommitted viewer minimap. Merged
the neutral control and minimap descriptions in the spec and acceptance table,
retained both log histories and verified the local source/test patch was unchanged.
After `npm ci`, 55 focused tests, types, lint, formatting, whitespace and the
rebuilt macOS viewer-controls spec passed. WDIO still logged a hook error.
Restored the production frontend (chunk-size warning) and passed release preflight.
Full native and transport CI on both platforms remains pending.

## 2026-12-16 — Keep map zoom buttons neutral after photo selection

Replaced Basemap's unstyled +/− buttons with the neutral outline IconButton
and disabled native appearance. Retained zoom handlers, limits and focus rings.
Added a post-marker style check to the desktop map spec and updated the guide,
capabilities and acceptance mapping.

All 22 Basemap/MapScreen cases, types, lint, formatting and whitespace pass.
An isolated macOS probe ran the new assertion with generated photos, verified
both theme classes, 36×36 controls, zoom in/out and nine unchanged files.
Corrected the probe's initial Tauri resource path and nonunique strip selector;
waited for theme transitions to settle. WDIO logged hook and shutdown errors
despite the pass. Production build (chunk warning) and preflight pass. Full map
suite and both-platform CI remain pending.

## 2026-12-16 — Start Structure Formater on Year → Month

Removed the introductory scope section from StructureFormatter and StructureFeedback.
Reused the Year → Month card from OrganizationPresets with original filenames.
Whole-catalog scope, saved rules and selected-photo defaults are unchanged.
Updated the guide, specification, acceptance mapping, App and formatter tests.

All 65 focused cases, types, lint, changed-file formatting, whitespace and
changed-scope React Doctor pass. The isolated macOS structure spec passed with
981 generated catalog items, session preset restoration and no mutation requests.
WDIO logged hook and shutdown errors despite the pass. Production build (chunk
warning) and preflight pass. Both-platform CI remains pending.

## 2026-12-16 — Custom folder for missing capture dates

Added **Custom folder** to Structure Formater. The rule editor, examples, review
and presets use one validated folder name. Date-dependent rules keep the original
filename and apply the chosen stem case. Updated the core organization resolver,
operation store, generated bindings, selected-photo preview, tests, guide,
specification and acceptance criteria. Custom templates use policy version 3
and cannot authorize selected-photo plans. The Undated default is unchanged.

All 126 focused frontend and 58 Rust cases passed, along with type checking,
lint, bindings, Rust formatting, core library Clippy, changed-file Prettier,
whitespace and changed-scope React Doctor after simplifying example rendering.
The rebuilt macOS structure spec verified custom paths, preset reload and no
mutation requests across 981 generated items. WDIO logged hook and shutdown
errors despite the pass. Production build (chunk-size warning) and release
preflight passed. Full CI on both target platforms remains pending.

## 2026-12-16 — Adapt maximum zoom to each photo

Updated viewerMotion, PhotoViewer and ViewerControls to use the decoded image
and viewport dimensions. Maximum zoom gives each source pixel eight CSS pixels
per side, with at least one step for tiny images. Zoom steps preserve the panned
centre and show sharp pixel edges at high magnification. Updated viewer tests,
the Foundation and viewer-controls desktop checks, guide, spec and acceptance criteria.

All 37 focused tests passed after correcting the pan test's layout mocks. The
macOS viewer-controls spec exposed scrollbar-dependent sizing on a 24 × 16
fixture. Measuring the full viewport fixed it. The rebuilt spec and a second
generated 450 × 600 portrait check passed, including fixture verification.
WDIO logged hook and shutdown errors despite both passes. Types, lint,
changed-scope React Doctor, formatting, whitespace, production build (chunk
warning) and preflight passed. Full Foundation and both-platform CI remain pending.

## 2026-12-16 — Choose mouse wheel behaviour in the photo viewer

Added Zoom (default) and Scroll to Settings → Browsing defaults. The native
preferences schema and generated bindings support older settings with no
wheel choice. App, LibraryScreen, MapScreen and FolderExplorer pass the saved
choice to PhotoViewer. The viewerMotion wheel handler uses the existing zoom
steps and leaves native scroll, modifier keys and horizontal gestures alone.
Updated the guide, specification, acceptance criteria, fixtures and tests.

All 71 focused frontend cases and five Rust preference cases passed after
correcting a test that expected a visible minimap with no canvas context.
The macOS viewer-controls test verified default wheel zoom, saving and reading
Scroll, and uncancelled wheel events in a reopened viewer using generated
photos. WDIO logged hook and shutdown errors despite the pass. Type checking,
lint, bindings, core library Clippy, formatting, whitespace, React Doctor,
production build (chunk warning) and release preflight passed. Windows saving
remains gated. Full CI on both platforms is pending.

## 2026-12-16 — Show the folder’s full drive in one Storage bar

StorageExplorer shows used and total capacity, scanned file types, other used
space and available space in a single bar. Opening a folder selects its drive.
The inspection model, storage aggregation, job runner and generated bindings
retain per-drive totals across pages. Hard links count once for allocation.
Unknown or conflicting allocation stays in other used space. Older reports
may cover only loaded rows. Updated the guide, spec, acceptance criteria and
Storage tests.

Passed 44 frontend and 31 core cases, bindings, core library Clippy, type
checking, lint, React Doctor, formatting, whitespace, production build (chunk
warning) and release preflight. Two macOS desktop runs with generated files
checked the bar at wide and compact widths, light and dark themes, filtering,
navigation and unchanged originals. WDIO logged setup and shutdown errors
despite both passing. Full macOS and Windows CI remains pending.

## 2026-12-16 — Full-width Storage and relative times

Removed the Storage width limit in InspectionScreen. RelativeTime now shows
the selected report's update time, the drive measurement in StorageOverview
and the file modification in StorageExplorer. Labels refresh while open and
expose the local date and time on hover. Scan history keeps local timestamps
to distinguish nearby scans. Updated the guide, spec and acceptance tests.

All 50 focused frontend cases passed after fixing refreshes across multiple
minute boundaries. The macOS Storage desktop test with generated files
verified full available width at 2048 and 660 px, the update label and
unchanged originals. WDIO logged setup and shutdown errors despite passing.
Type checking, lint, React Doctor, formatting, whitespace, production build
(chunk warning) and release preflight passed. Full CI on both platforms
remains pending.

## 2026-12-16 — Remove the two lines above completed Storage results

InspectionScreen clears the Storage completion notice and shows the selected
report's time and status in Measurement details. Background checks, incomplete
scan warnings and errors remain visible. Updated the guide, spec, acceptance
criteria and component and desktop tests.

Passed 50 focused frontend cases and the macOS Storage test with generated
files. WDIO logged hook and shutdown errors despite the pass. Types, lint,
formatting, whitespace, production build (chunk warning) and release preflight
passed. Full macOS and Windows CI remains pending.

## 2026-12-16 — Storage title bar search and filter sidebar

InspectionScreen and StorageExplorer put live search and Filter in the title
bar. Photos and Storage share FilterButton and FilterSidebar. StorageFilters
uses InspectionChoiceCards for file type, camera, modification age and minimum
size. Applying changes filters loaded files and preserves drive totals. The
map keeps its display and grouping controls. Updated the guide, specification,
acceptance criteria, component tests and desktop Storage test.

All 60 focused frontend cases passed after waiting for radio selection and
distinguishing the result count from camera totals in tests. The macOS smoke
test used generated files and checked Photos, search, applying and resetting
cards, Escape, focus return, compact and wide layouts and unchanged originals.
WDIO logged hook and shutdown errors despite the pass. Types, lint, React
Doctor, formatting, whitespace, production build (chunk warning) and release
preflight passed. Full macOS and Windows CI remains pending.

## 2026-12-16 — Simplify the Storage overview

Removed the counting accordion and loaded-file explanation from StorageOverview
and StorageExplorer. Kept conditional warnings and paging controls. Updated the
recipe, component tests, guide, spec and acceptance criteria. All 51 focused
frontend cases, type checking, changed-file lint, formatting and whitespace
checks passed. Native tests were not rerun for this display change. Full CI
on both platforms remains pending.

## 2026-12-16 — Use Lucide for interface icons

Pinned Lucide React 1.93.0 in the npm manifest and lockfile and bundled its
licence. Replaced hand-drawn controls and text symbols in navigation, title
bars, photo, map, Storage and utility components. AppIcon shares sizing and
colour, the favourite heart keeps its animation and global CSS uses Lucide's
generated chevron for native selects. Preserved the logo and illustrations.
Updated icon, Storage and album tests, dependency notes, guide, spec and
acceptance criteria.

All 681 frontend and 15 release tests passed. Type checking, lint, React
Doctor, formatting, whitespace, npm audit, production build and release
preflight passed. Verified the shipped chevron and licence. Chakra type
generation succeeded in a temporary directory despite an engine warning
from a CLI dependency. Vite warned about chunk size.

Five macOS desktop checks passed on generated fixtures covering Storage,
control consistency, favourites, viewer controls and albums. A temporary
Storage check verified the chevron loads in both themes. WDIO logged hook
and shutdown errors despite passing assertions. Full macOS and Windows CI
remains pending.

## 2026-12-17 — Remove the Storage map footer and folder totals accordion

Removed the instructions and redundant StorageReview browser from
StorageExplorer. Kept folder navigation in the main map and left native
accounting unchanged. Updated component tests, both desktop specs, the
guide, spec and acceptance checks.

All 28 focused frontend tests passed. A generated-fixture macOS Storage
run included the revised Foundation folder checks and verified the displayed
count, logical bytes, navigation and originals. WDIO logged setup and shutdown
errors despite the pass. Type checking, focused lint, formatting, whitespace,
production build (chunk warning) and release preflight passed. Full macOS
and Windows CI remains pending.

## 2026-12-18 — Recover catalog startup after macOS device renumbering

Reproduced the owner mismatch from read-only directory metadata after reboot.
The v1 scope matched the original path and all directory IDs using the saved
device number. In core catalog_restore/activation.rs the macOS compatibility
check reconstructs that scope for one device and verifies the default file
against the existing Keychain seal, including its volume UUID. SQLite gets
the live identity. Missing or initializing authority cannot seed a catalog on
this path. No marker, credential or restore descriptor migration was needed.
In src-tauri catalog_startup.rs and main.rs, blocked catalog opens show the
error and request exit before workers start, avoiding a Tauri setup panic.
Updated activation tests, specification, acceptance criteria and user guide.

Passed five startup tests, 20 default recovery tests (two gated), all 26
feature-enabled catalog_restore cases including both gated native tests,
two session-owner tests and the three-launch macOS generated recovery suite.
WDIO logged hook and shutdown errors despite passing receipts. Rust formatting,
Clippy for both packages, whitespace, production build (chunk warning) and
release preflight passed. Device renumbering was simulated on test data.
The development app reloaded past the owner check. User Keychain approval
and a successful live catalog open were not verified. Full macOS and Windows
CI and packaged recovery gates remain pending.

## 2026-12-18 — Storage review before shipping

The drive usage test reproduced 1,536 attributed bytes instead of 1,024
when two aliases reported equal allocations but different logical lengths.
Updated inspection/storage.rs to exclude that object's allocation while
retaining both paths. StorageMap now uses the same surface tint for all
colour modes. The StorageExplorer and desktop tests check actual radio
selection. Updated the spec and acceptance checks.

Passed 681 frontend tests, six Rust storage tests, the native inspection
pipeline test, Clippy, types, lint, formatting and whitespace. The macOS
Storage test passed with generated files. WebdriverIO used its DOM scroll
fallback after timeouts and logged hook and shutdown errors. The calculated
minimum contrast for normal tile text exceeds 4.5:1 in both themes. Full
macOS and Windows CI remains required before merge.

## 2026-12-19 — Start desktop development in a fresh worktree

Reproduced `npm run desktop:dev` failing on missing restic. Updated
`desktop-dev.mjs`, `tauri.mjs` and `prepare-backup-helpers.py` to prepare missing
helpers only for desktop development and reject changed executables before
downloading. Builds still check installed pins. After a Vite lock conflict and
Windows file watcher errors, separated the desktop cache in `vite.config.ts`
and excluded Cargo output from watching. Updated README and Development.

Both pinned Windows downloads verified. The native window opened twice, including
a restart without helper downloads alongside an existing frontend server.
A disposable launcher check with a stub Tauri CLI covered cached preparation,
port forwarding, build refusal and a changed executable. All 10 cases in
`test_backup_helpers.py` and 15 release policy tests passed. Typecheck passed
after correcting the optional cache setting. Focused ESLint, Prettier and
`git diff --check` passed. The UI logged unrelated `:first-child` SSR warnings.
macOS and full native and transport CI remain pending before merge.

## 2026-12-19 — Impeccable review of common desktop UI problems

Fetched `feat/conductor-workspace-id-retrieval` and confirmed both heads were
`b30d893`. The fast-forward check needed no merge. Preserved concurrent desktop
tooling edits. Updated App, JobsButton, ErrorToast, RootSetup and SettingsScreen
to keep navigation usable, show one startup recovery action and keep picker
errors clear of compact controls. Updated LibraryHeader, LibraryScreen,
PhotoCollection, PlaceSearch, SearchField and FolderExplorer for empty results,
search focus, filters, library counts and paging. Corrected Structure Formatter
labels and adjusted SegmentedControl, OrganizationPresets and StructureFlowFooter
for narrow layouts. Updated renderer tests, desktop specs, design notes, guide,
specification, architecture terminology and acceptance checks.

The first new filter test needed the existing jsdom dialog stub pattern.
The first type check hit an optional Vite cache setting during concurrent edits.
After correction, 170 tests across 22 files, strict compilation, lint, the
production frontend build in `.context/ux/build`, formatting and whitespace
checks passed. Vite warned about large chunks. Chrome checks used simulated
IPC in both themes, including 1180 × 780, 660 × 560 and smaller content areas.
After correcting incomplete fixture replies and a navigation timeout, verified
retry visibility, sidebar access, search clearing, focus and layout geometry.
Development console warnings included SSR selectors and toast lifecycle updates.
No native desktop run or real library access for this pass. Full Windows and
macOS CI remains required before merge.

## 2026-12-20 — Start Duplicates setup at Match mode

Removed the marked introduction, repeated explanation and settings disclosure
from InspectionScreen. Scan settings reopens the controls above saved results.
The scan rules and the Integrity and Storage introductions are unchanged.
Updated the component tests, desktop utility and foundation checks, build
specification, acceptance criteria and user guide.

All 31 focused tests in four files, type checking, lint, formatting and
whitespace checks passed. Vite declined a second server, so the Chrome check
used the running local preview with simulated IPC. Verified the dark layout
at 1343 × 1000 and 660 × 560. No native desktop suite or real library access.
Full Windows and macOS CI remains required before merge.

## 2026-12-20 — Filter scan details in Jobs

Added All, Skipped and Issues to each expanded scan on Current Jobs and
Past Jobs. JobsPage filters the saved entries locally, keeps the selection
during progress updates and explains the 200-entry limit. Cached previews
stay separate. The Rust scan adapters, library model, store, service and
generated IPC bindings now distinguish exclusions, issues and skips that
also count as issues. Older link and placeholder records remain readable.
The catalog schema, job counters and original-file access are unchanged.

Updated JobsPage, import output and desktop Jobs tests, the user guide,
architecture, specification and acceptance criteria. All 47 focused frontend
tests and two Windows Rust fixture tests passed. Type checking, lint, core
Clippy and binding drift checks passed. Rustfmt passed after correcting line
wrapping. The production frontend built with a large-chunk warning. Chrome
with simulated IPC verified arrow keys and layout in light and dark modes
at 1180 × 825 and 660 × 560.

The isolated Windows Jobs desktop test passed the filter checks, both window
sizes and the generated-source audit. Initial wrapper checks missed the
driver port. The final run verified the same executable and PID before and
after the test and confirmed graceful process exit. WDIO logged an executeAsync
setup error, JSON type errors and a session reset after exit. The ordinary
frontend rebuild, release preflight, Prettier and whitespace checks passed.
No personal library was tested. Full Windows and macOS CI remains required.

## 2026-12-20 — Retry from Jobs issue details

Moved Retry scan and Retry thumbnails beside expanded details for finished
jobs with issues in JobsPage. Kept the existing library-wide retry command
and explained its scope. Confirmed retries refresh status and focus Current
Jobs. Requests in progress, native refusals and failed refreshes have distinct
feedback. Updated the component and desktop Jobs tests, guide, specification
and acceptance criteria.

All 52 focused frontend tests, type checking and lint passed. Chrome with
simulated IPC showed the controls at 1180 × 825 and 660 × 560. The first
isolated Windows run retried successfully but attempted the thumbnail menu
before the UI caught up. Waiting for the retry outcome and idle job count
resolved it. The rerun passed, including the new scan ID, generated-source
audit and verified app exit. WDIO still logged setup and JSON errors and a
session disconnect after exit. No personal library was tested.
The production build, release preflight, Prettier and whitespace checks passed.
Vite warned about large chunks. Full Windows and macOS CI remains required.

## 2026-12-20 — Explain file issues in Jobs

The Windows metadata reader discarded its reason on failure. Updated the
media decoder, metadata worker and library supervisor to pass known public
errors while keeping private diagnostics out of job records. Distinguish
empty files, format and data problems, EXIF and keyword errors, size limits
and timeouts. Translate known ExifTool errors without displaying arbitrary
helper text. The scan and thumbnail jobs now explain common access problems.
The store clarifies older generic errors in Details and the inspector on
read. No catalog rewrite, automatic retry or original-file change.

Updated the specification, architecture, acceptance criteria and user guide.
Added media process, Windows scan, worker, library service and native Jobs
checks. All 52 focused frontend tests and the isolated Windows Jobs test
passed, including the Issues view, retry, unchanged generated sources and
verified process exit. WDIO still logged setup and JSON errors and a session
reset after exit. The production build and release preflight passed with a
Vite warning about large chunks.

All 29 focused Rust tests passed with fixture probes, including generated
JPEGs with malformed EXIF and keyword data, scan retry and preserved job
history. Core and integration Clippy, Rustfmt, desktop ESLint, Prettier and
whitespace checks passed. No personal library was accessed. Full Windows
and macOS CI remains required before merge.

## 2026-12-20 — Compact scan controls and test window title

Changed PreparationBanner, LibraryScreen, App and JobsPage to place an alert
count beside icon-only pause and stop buttons. The count opens the displayed
job with its issues expanded. Completion follows the job into Past Jobs.
Closing Jobs restores focus to the count when available. The Tauri main
window adds `[Testing]` only with the desktop-test feature. Updated component
and library tests, the foundation and Jobs desktop cases, guide, development
instructions, specification and acceptance criteria.

The initial checks caught a transient retry button and asynchronous focus.
The corrected Jobs tests and all 80 focused frontend cases passed. Chrome
with simulated IPC verified one-row layout at 1180 × 780 and 660 × 560,
a 200-entry list, keyboard navigation, completion and focus return. The
first desktop title assertion used a window module unavailable in the test
runner. The native title command verified `[Testing] Stillharbour` in the
passing Windows Jobs rerun, including the generated-source audit and
verified process exit. WDIO still logged setup and JSON errors and a
disconnect after exit. TypeScript, focused ESLint, Rustfmt, the ordinary
build and release preflight passed. Vite warned about large chunks.
Clippy passed for both the default and desktop-test app configurations.
Prettier and whitespace checks passed. No personal library was used.
The full foundation suite and macOS checks remain for CI before merge.

## 2026-12-20 — Resolve main conflicts for PR #35

Merged main at `a266cbc` into `naughty-tiger`. Compared the squashed
baseline with `b30d893` to resolve 13 conflicts while retaining the branch's
UI, tests and documentation. Kept main's FilterSidebar Escape handling,
StorageExplorer focus test, metadata select-arrow check and development notes.

All 122 focused frontend tests passed. The TypeScript and Vite build,
focused ESLint, desktop helper syntax, Prettier and Git whitespace checks
passed. Vite warned about large chunks. No native suites were rerun locally.
Windows and macOS CI remain required before merging the PR.

## 2026-12-20 — Repair Foundation desktop checks for PR #35

Run `50562426173` showed a macOS scan with zero issues and a Windows
formatter arrow key sent while the folder field retained focus. Added a
Jobs-only oversized file in `library_fixture.rs` and the test command in
`src-tauri/src/main.rs`. The Jobs spec checks its filter membership, the
32 MiB explanation and a real retry. Matched the test document title in
`src/main.tsx` to the native title. The Structure Formatter spec waits for
radio focus and rejects empty layouts. Updated development and acceptance
guidance. Production scanning and limits are unchanged.

Both generated Windows desktop specs passed, including source verification
and process exit. Structure Formatter also passed at the CI viewport of
1028 × 741. The initial Windows failure did not reproduce locally. WDIO still
logged setup and shutdown errors, with no title mismatch in the reruns.
All 69 focused frontend tests, desktop-test Clippy, Rustfmt, ESLint,
Prettier, Git whitespace checks, both builds and release preflight passed.
Vite warned about chunk sizes. Full Windows and macOS CI remains the merge
gate.

## 2026-12-20 — Review all Stillharbour pages

Recorded a local Impeccable critique for setup and all 12 destinations.
The Windows test build and native review used generated media at 1180 × 780 and 660 × 560, with selected intermediate
widths. The fixture verified 31 unchanged files. Two independent reviews found
47 issues, led by album scope, filter reset and integrity coverage. No application
code changed. The ordinary frontend rebuild and release preflight passed, with
a Vite chunk size warning. This review leaves macOS, assistive technology,
preservation and release gates open. Verify fixes with focused regressions
and full CI on both platforms before merge.

## 2026-12-20 — Keep Map thumbnails visible during scans

Updated the geography query to use the first indexed matching photo per cell.
MapScreen retains markers and the selected strip during refreshes, with stale
actions disabled. Basemap reuses unchanged preview images. Updated the spec,
acceptance tests and user guide, and added geography, MapScreen and native
[scan regressions](../tests/desktop/map-scan.e2e.mjs).

Ten geography tests, 45 focused frontend tests, Clippy, Rust formatting,
TypeScript, targeted ESLint and Prettier passed. The first native test window
excluded London after zooming. With both locations in view, the Windows scan
and Map-to-Photos tests passed. The count rose from one to two with the same
marker and strip image nodes and URLs. A second location showed a preview,
and all nine generated files verified unchanged. WebdriverIO logged service
hook and shutdown errors despite passing both specs. No real library was used.
The ordinary frontend rebuild, release preflight and whitespace checks passed.
Vite warned about chunk size. Full Windows and macOS CI remains required
before merge.

## 2026-12-20 — Show the active count on Current Jobs

Moved the duplicate running-job summary into a numeric badge on the Current
Jobs tab. JobsPage uses the same count as the sidebar, including when Past
Jobs is selected. At zero it hides the badge and retains the empty message.
Updated the component and native Jobs tests, spec, guide and acceptance criteria.

All 29 focused frontend tests, targeted ESLint and Prettier, and the Windows
Jobs test passed. The generated fixture verified the sources. Checked the
rendered badge against the sidebar and reviewed the compact history view.
WebdriverIO logged setup and shutdown errors despite the passing assertions.
The ordinary frontend build, release preflight and whitespace checks passed.
Vite warned about chunk size. Full Windows and macOS CI remains pending.

## 2026-12-20 — Lead Jobs items with the task and estimate indexing time

Merged `origin/naughty-tiger` through `64289db` into `mundane-rat`, retaining
the Map and Current Jobs badge edits alongside issue filtering and retries.
JobsPage and ScanJobProgress now place the indexing or thumbnail task above
the bar and the library with the counts below. The scanner starts its clock
after filename discovery, excludes time waiting at pause boundaries and uses
the existing status message for the estimate. Progress writes preserve pause
and stop messages. Updated the scan, inventory and service code, Jobs and
scan tests, user guide, specification and acceptance criteria.

Passed 96 focused frontend cases, 11 Rust unit cases, the generated Windows
NTFS scan, and the Windows Jobs, Map scan and Map-to-Photos desktop tests.
Checked the indexing layout with sample progress in Edge at 1180 × 780 and
660 × 560. The native tests used generated data and verified unchanged sources.
Clippy, Rustfmt, focused ESLint, Prettier, the ordinary frontend build, release
preflight and whitespace checks passed. WebdriverIO logged service and shutdown
errors despite passing assertions. Vite warned about chunk size. Full Windows
and macOS CI remains required before merge.

## 2026-12-20 — Expand job cards and review library removal in a dialog

Checked the local and remote `naughty-tiger` tips. Both pointed at `64289db`,
already merged into `mundane-rat`. Added JobCard and updated JobsPage and
the copy, inspection and organization progress components. Expanded cards
show supported actions, issue filters and recovery reviews. LibraryMaintenance
now keeps review, errors and completion together in a modal. LibraryLocations
allows removal review while scanning. Relinking still waits for the scan.

Replaced the Windows cleanup stub in `library/cache_cleanup.rs` with a
handle-relative NTFS adapter in `cache_cleanup/windows.rs`. Only indexed,
validated preview files qualify. The adapter checks absence after closing
the file. It makes no power-loss durability claim. Updated service tests,
`windows_library.rs`, the Tauri comparison fixture, foundation and maintenance
desktop tests, component tests, specification, acceptance criteria and guide.

Fourteen Rust unit tests, six Windows library tests and 110 focused frontend
tests passed. The Windows desktop tests verified pause and resume, dialog
focus, Escape, removal with eight previews, retention of a second library
and its preview count, and unchanged generated sources. A sharing conflict
required a new review. Clearing previews and removing an empty-cache library
preserved the photo, sidecar and unrelated cache file. A running app held
the usual executable, so the final instrumented build and WebdriverIO run
used `target/desktop-maintenance`. Rustfmt and core Clippy passed. No real
library was used. Full Windows and macOS CI remains required before merge.

## 2026-12-20 — Show running jobs before queued work

JobsPage now sorts current cards by state, preserves ties and keeps expansion
with the job through handoff. ScanJobProgress shows a queue label without
moving fill or percentage. InspectionJobProgress and OriginalJobProgress
also withhold animated progress while queued. Updated component tests, the
specification, acceptance criteria and user guide.

All 137 focused frontend tests passed, including the queued-first input,
running-first display, expansion, progress and badge transition. Checked
the two-card example in Edge at 1180 × 780 and 660 × 560. The preview
server logged file-watcher and server-rendering selector warnings. Both
Windows desktop tests passed using generated fixtures. Targeted ESLint,
Prettier, the ordinary frontend build, release preflight and whitespace
checks passed. Vite warned about chunk size. Full Windows and macOS CI
remains pending.

## 2026-12-20 — Lead job cards with the action and simplify folder locations

JobsPage and ScanJobProgress share the action and outcome labels in
`library/jobProgress.ts`. Current and past scan and thumbnail cards keep the
library below the bar, including while queued. LibraryLocations, RootSetup
and LibraryMaintenance use `utils/folder-display-path.ts` to show ordinary
Windows drive and UNC paths without their extended prefix. The stored path,
native IDs and other namespaces stay unchanged. Updated component tests,
the foundation and maintenance desktop tests, guide, spec and acceptance criteria.

All 108 focused frontend tests and both generated Windows desktop tests
passed. Verified the paused thumbnail heading, the simplified path in
Settings and its dialog, and the two-card layout in Edge at 1180 × 780
and 660 × 560. The preview server logged watcher and selector warnings.
Targeted ESLint, Prettier, the ordinary frontend build, release preflight
and whitespace checks passed. Vite warned about chunk size. Full Windows
and macOS CI remains pending.

## 2026-12-20 — Speed up Windows indexing before thumbnails

Investigated multi-hour SSD indexing. The metadata worker decoded each photo,
applied orientation and encoded a 32-pixel PNG just to get source dimensions.
`media.rs` and `media/metadata.rs` now share bounded header and ICC checks.
`media/metadata/keywords.rs` reuses that decoder. The source digest, revision
checks, worker isolation and preview job remain in place. Updated the spec,
acceptance criteria, guide, development instructions and the `media_process`
and `windows_library` tests.

With previews held, the original Windows debug scan exceeded the first
30-second test deadline. With a 120-second probe deadline, eight generated
12 MP JPEG files (1,687,260 bytes each) took 43.969 seconds before the change
and 0.577 and 0.743 seconds on two runs after it. The probe times registration
through scan completion, excluding fixture creation. This is a small local
sample using the core worker. No real library was tested.

Passed 59 focused Rust unit tests, nine worker and Windows library integration
tests, and four generated Windows desktop tests covering Jobs, maintenance,
map scanning and Map to Photos. The separate timing probe also passed.
Clippy initially found two keyword tests using the old function signature.
After updating them, Clippy, Rust formatting, Prettier, local documentation
links, whitespace checks, the ordinary frontend build and release preflight
passed. Vite warned about chunk size. Full Windows and macOS CI remains pending.

## 2026-12-20 — Move theme selection to Settings

Removed AppearanceToggle from PageHeader. SettingsScreen now leads with
ThemeSettings, using SegmentedControl and the saved preference from
`use-color-mode.ts`. System follows live OS changes and remains selected.
Existing Light and Dark choices persist. Theme changes apply immediately,
independent of the defaults form. Updated the component and desktop tests,
spec, acceptance criteria, guide and TypeScript notes.

After waiting for the provider to apply the selected theme, 111 focused
frontend tests passed, including simulated OS changes. Windows appearance,
controls, display and cross-page header checks passed. Inspected Settings at
1180 × 780 and 660 × 560. The separate page-chrome photo hover check timed
out on repeated runs. The visible, focused WebView reported no mouse moves
and no hovered element. The tile centre passed hit testing. No hover assertion
was relaxed. ESLint, Prettier, local links, whitespace, the ordinary frontend
build and release preflight passed. Vite warned about chunk size. The full
foundation suite and Windows and macOS CI remain pending.

## 2026-12-20 — Open saved photo library folders from Settings

Added LibraryFolderLink to LibraryLocations and RootSetup for saved paths in
Library locations and Scan settings. The picker and removal dialog keep plain
text. SettingsScreen forwards errors without submitting a form. The library
model, generated bindings and Tauri dispatch accept only the root ID. The core
service checks the directory chain, identity and volume before handing the
catalog path to `open_folder.rs` for Explorer or Finder. Updated the Cargo
manifest and lockfile, dependencies, spec, acceptance criteria and guide.

Passed 61 focused frontend tests, seven Windows library tests (one manual
timing probe ignored), the generated Windows Jobs and Settings desktop test
and 15 release and dependency tests. Inspected the Windows Settings links.
The native tests verified the path at the handoff and rejected missing or
replaced folders, unknown IDs and extra paths. Bindings, Clippy, Rust formatting,
ESLint, Prettier, documentation links, whitespace, the production frontend
build and release preflight passed. Vite warned about chunk size. Checked the
macOS dependency features only. Opening actual Explorer and Finder windows
with generated folders and full Windows and macOS CI remain pending.

## 2026-12-20 — Show activity on running job cards

Added cycling dots to JobCard titles for running scans, thumbnails, copies,
inspections and organization jobs. JobsPage and the progress components pass
the native running state. Theme keyframes keep the title width stable without
extra polling. The dots are decorative, stay still with reduced motion and
disappear when the job leaves the running state. This shows the reported
state and cannot detect a stalled worker. Updated JobsPage and desktop tests,
the spec, acceptance criteria and guide.

Passed 82 focused frontend tests and both Windows desktop Jobs checks with
generated photos. Verified motion at a fixed count, a stable title width,
pause and resume, then repeated the card test with reduced motion confirmed
in WebView2. Inspected collapsed and expanded cards. Chakra type generation,
ESLint, Prettier, documentation links, whitespace, the production frontend
build and release preflight passed. Vite warned about chunk size. Full
Windows and macOS CI remains pending.

## 2026-12-20 — Video previews, camera details and ICC profiles

Added AVI to new scan defaults alongside MP4. Saved extension lists stay
unchanged. MOV and M4V are opt-in. The core media and library workers,
desktop entry point and Cargo dependencies implement the bounded, read-only
video path in [ADR 0099](decisions/ADR-0099-video-posters.md). AssetTile,
PhotoViewer, OriginalPhoto, ViewerImage and Inspector now show film markers,
cached stills and available track details. Playback is outside this change.
Updated the bindings, scan and cache policies, EXIF reader, ExifTool fields,
ICC conversion, tests, generated fixtures, spec, acceptance criteria and guides.

Passed 48 focused Rust tests, 130 frontend tests, 15 release tests and the
Windows desktop media test. Inspected gallery and viewer screenshots and
verified the three generated originals stayed unchanged. Windows worker probes
covered rotated MOV, M4V, 1080p and 4K H.264, an MP4 with 64 MiB of padding
and an unsupported AVI codec that retained track details. ICC tests covered
sRGB, Display P3, Adobe RGB, grayscale and transparency. Clippy passed after
fixing the alpha copy loop. ESLint, binding verification, formatting, local
links, whitespace, the production frontend build and release preflight
passed. Vite warned about chunk size. Full Windows and macOS CI,
native macOS media verification and packaged acceptance remain open.

## 2026-12-20 — Show job estimates in hours and minutes

Updated the native scan and rendition jobs to use a shared formatter in
job_control.rs. A 355-minute estimate now reads “About 5 hours and 55 minutes
remaining”. Whole hours omit zero minutes. Both jobs spell out units, handle
singulars and show “Less than a minute remaining” for short waits. Thumbnail
jobs no longer predict another minute after exhausting the inventory. Updated
JobsPage and PreparationBanner tests, the spec, acceptance criteria and guide.

Passed 45 frontend tests and six focused Rust tests, including two Windows
library checks with generated files. TypeScript, ESLint, Clippy, Rust and
Prettier formatting, documentation links and whitespace checks passed.
Full Windows and macOS CI remains pending.

## 2026-12-20 — Prepare gallery thumbnails faster and display them without blur

Changed the background job and store to cache 256-pixel previews. The
library service checks the cache under the volume lease, accepts full
batches across compatible policies and orders eviction candidates only
when over budget. The 256 MiB disk budget is unchanged. Larger previews
can displace older entries sooner. Cargo development profiles optimise
image decoding, resizing and encoding. AssetBrowser, AssetTile, ExplorerCanvas,
renditionPlan and previews request one tier per photo, consult the cache
while scrolling, poll pending items and show the prepared image without
a blur or fade. The planner budgets for the fallback until the upgrade
loads. Updated tests, the Windows timing probe, spec, acceptance criteria,
architecture, guide and development notes.

On Windows the isolated development worker took 3.006–3.074 s to make a
256-pixel preview from a generated 4000 × 3000 JPEG before optimisation.
Two sets of three runs after optimisation took 0.153–0.251 s per preview.
The separate eight-file Windows probe took 3.781 s and 1.643 s to prepare
fresh previews, then 96 ms and 84 ms respectively for cached passes.
These generated samples do not predict packaged or personal library times.

Passed 58 focused Rust tests and 123 frontend tests. The Windows media
desktop test passed. A separate generated gallery check observed 28 image
loads without a blur or timed reveal. Inspected the in-progress and completed
gallery and verified unchanged fixture originals. Clippy, type checking,
ESLint, formatting, documentation links, whitespace, production frontend
build and release preflight passed. Vite warned about chunk size. Native
macOS, complete CI and package qualification remain pending.

## 2026-12-20 — Integrate the current PR base for review

Merged the latest naughty-tiger changes from f00b689 into mundane-rat
for a pull request based on #35. Kept both implementation histories and
the mutually exclusive Jobs and media fixtures. The desktop-test command
in src-tauri/src/main.rs obtains application state from its validated
window after Clippy flagged the combined argument count. Documented the
fixture selectors in the development guide. Production commands are unchanged.

The Windows Jobs and media desktop specs passed on the combined build.
Desktop-test Clippy, Rust formatting, ESLint, Prettier, documentation links,
whitespace, the production frontend build and release preflight passed.
Vite warned about large chunks. Full Windows and macOS CI remains the
merge gate.

## 2026-12-20 — Keep formatter controls visible and wait for desktop readiness

In Foundation run `50567822064`, macOS passed all checks including Jobs.
Windows again lost the formatter's radio groups after editing the custom
folder. Waiting for focus alone failed.
Moved the size container outside the fieldset in StructureEditing and
adjusted OrganizationPresets and SegmentedControl to share the available
width. The desktop spec checks all five groups. The notification case now
waits for the responsive sidebar before measuring. Storage and metadata
tests wait for enabled controls, including inherited fieldset state.
Updated development and acceptance guidance.

All 121 focused frontend tests passed. Windows desktop checks passed for
notifications, Storage, metadata export, Jobs and Structure Formatter,
including a second formatter run at 1028 × 741. The isolated processes
exited as verified despite WDIO setup and disconnect diagnostics.
TypeScript, test and production builds, release preflight, focused ESLint,
Prettier and Git whitespace checks passed. Vite warned about large chunks.
The hosted Windows WebView2 version differs from the local version.
Both hosted platforms must pass before merge.

## 2026-12-20 — Play videos in the large viewer

The requested player opens paused. PhotoViewer and VideoPlayer keep the
native timeline clear of Info, Favorite and filmstrip actions. Seeking keys
stay with the player. Switching files or closing releases the stream. The
gallery still uses posters. Added the core and Tauri playback modules,
generated policy binding, scoped media CSP, tests and [ADR 0100](decisions/ADR-0100-video-playback.md).
Requests validate the registered video, root and revision and read up to
2 MiB at a time. Updated the spec, acceptance criteria and guides.

The generated Windows desktop MP4 played, paused and sought across requests.
Info preserved position. A separate WebView2 probe confirmed fullscreen
entry and exit and decoded AAC bytes while muted. The Motion JPEG AVI fell
back to its poster, Info and retry. All three fixture originals were unchanged.
The focused viewer suite passed 23 tests, core and Windows media checks
passed nine, Tauri passed the response test and 15 release policy checks
passed. Both worker process tests passed on Windows after correcting the
oversize assertion to expect each platform’s documented message. The previous
macOS CI failure requires a fresh macOS run. Audible output and packaged
playback remain unverified.

## 2026-12-20 — Allow Windows snapshots while the cache is open

Reproduced the PR's Windows catalog snapshot failure with a disposable
managed destination. Cache cleanup held the app data directory with read
sharing only. The Windows filesystem adapter and cache cleanup now permit
directory writers on that app-owned handle while still denying deletion.
Scanned roots retain their original sharing rules. The snapshot publisher
and original-file operations are unchanged.

Updated the spec and acceptance tests. Added a regression that publishes a
sibling snapshot while the cache stays pinned, rejects a name collision and
reopens the saved catalog. All 22 selected Windows and core tests passed,
including the original CI failure, short paths, redirected caches, locked
entries, maintenance and video ranges. The macOS library flow target has
no runnable tests on Windows. Native CI remains the merge gate.

## 2026-12-20 — Reconcile the video PR with the merged Jobs branch

After #35 merged into main as bd1bb0b, GitHub reported conflicts on #36.
Used f00b689 as the shared pre-squash state to integrate the remaining
11 files. Kept the formatter’s outer size container, the Settings label
binding on SegmentedControl, the later desktop test readiness checks and
both documentation histories. Applied Rustfmt to the cache regression.

The combined tree passed 83 frontend tests and the Windows media, library
maintenance and Structure Formatter desktop specs. The six snapshot and
cache checks passed again. Rustfmt, generated bindings, ESLint, the frontend
build and release preflight passed. Vite warned about large chunks. The
earlier Clippy runs covered the Rust changes before formatting. Hosted
Windows and macOS CI must pass before merge.

## 2026-12-20 — Recover stale entries in Current Jobs

Fixed the reported stalled jobs and cancellation failures. The library service
and store now reconcile unfinished scan/thumbnail records against live owners
on status refresh, retaining interrupted history, counts and issues. Admission
publishes the scan row and owner under one lock; queued thumbnail work and the
discovery handoff remain live. Cancellation accepts a job that already finished
and still rejects unknown IDs. The foundation hook ignores superseded status
responses so an older poll cannot restore a finished job. Updated the service,
Jobs and hook tests, specification, acceptance criteria and user guide.

Passed 81 focused frontend tests, 14 Rust service tests with fixture probes and
10 generated Windows library integration tests; the manual timing probe was
ignored. One wider frontend run exposed an existing Jobs tab transition race;
waiting for the details panel to disappear retained the assertion and the
rerun passed. TypeScript, focused ESLint, core Clippy with fixture targets,
Rustfmt, Prettier and whitespace checks passed. No real library was tested.
Desktop WebView checks, native macOS and full Windows/macOS CI remain pending;
merge and preservation gates stay closed.

## 2026-12-20 — Fix Structure Formatter focus in Foundation checks

Windows run 50609265645 found keyboard focus on the body when the simulation
heading appeared. A temporary React Profiler probe observed the same timing
at commit in five runs. StructureSimulation now focuses the heading during
layout. All five repeat probes found the heading focused at commit.
Updated the component test and desktop spec to check the dialog transition,
completion focus and disabled execution. Updated the acceptance criteria.

The first desktop run passed the focus check but missed a later drag after
resizing. The spec now waits for the compact sidebar and all four chips
before measuring, then uses the existing pointer drag. Both Windows desktop
reruns passed on the same instrumented build. All 727 frontend tests passed
across 113 files. Focused ESLint, the production build and release preflight
passed. Vite warned about large chunks. Hosted Windows and macOS checks
remain required before merge.

## 2026-12-20 — Merge mundane-rat into peachy-insect

Integrated `origin/mundane-rat` at `84f559d` and retained both entries in
this log, the only conflict. The Structure Formatter focus and drag changes
and their acceptance criteria merged cleanly alongside the Jobs queue fix.
All 45 focused Jobs, status hook and Structure Formatter tests passed.
Prettier and Git whitespace checks passed. Full Windows and macOS CI remains
required before merging into main.

## 2026-12-20 — Wait for Map filter dismissal in Foundation checks

Windows passed run 50611749017. On macOS the Map desktop test checked
focus as soon as the trigger collapsed, before the popover's scheduled
focus return. Updated tests/desktop/map.e2e.mjs and the acceptance criteria
to require a collapsed trigger, an unmounted dialog and focus back on
Filters after both Close and Escape. Application behavior is unchanged.

All 18 Map component tests, focused ESLint and two consecutive Windows
desktop Map runs with generated fixtures passed. Fresh hosted checks on
both platforms remain required before merge.

## 2026-12-20 — Integrate the Map test update from mundane-rat

Merged `186d01c` into `peachy-insect`. Kept both implementation log entries
and verified that the desktop Map spec matches the incoming commit. The Map
acceptance criteria merged cleanly. All 18 Map component tests and focused
ESLint passed. Native desktop tests were not rerun. Windows and macOS CI
remain required before merging into main.

## 2026-12-20 — Harden albums, selection, filters and Settings

Updated App, LibraryScreen, the library controller, AlbumEditor and filter
components to retain album membership, clear optional filters, explain invalid
ranges and selection limits, and reject stale selections. Settings uses the
WebView user agent to disable unsupported Windows defaults. Library locations
and preview settings explain job effects. LibraryMaintenance checks review
identity and scope before confirmation. Updated tests, specification,
acceptance criteria and user guide. No native commands changed.

All 116 focused tests in 15 files, TypeScript and focused ESLint passed.
Checked generated filter and Settings fixtures in a browser at 1180×780 and
660×560. Native WebView checks and Windows and macOS CI remain pending.

## 2026-12-20 — Clarify Integrity, Backup, Sync, Map and recovery

Updated InspectionScreen, IntegrityFindings, SnapshotWorkflow,
SnapshotRecoveryInspection, SyncScreen, SyncWorkflow, MapScreen and
CatalogSwitchStopped, plus component tests and the guide, specification and
acceptance criteria. Separated incomplete checks from damage, uploads from
verified restores and switch preparation from restart. Kept native operations
and all approval requirements unchanged.

All 147 tests in 13 focused files passed after updating two old wording
assertions. TypeScript and ESLint passed. Checked browser fixtures for
Integrity and snapshot inspection at 1180×780 and 660×560 and catalog switch
messages at 660×560 and 590×390. Native recovery and both platforms’ CI
remain unverified. No real library or repository was used for testing.

## 2026-12-20 — Adapt viewer and album toolbars to intermediate widths

AlbumsPage and PhotoViewer now use container widths after sidebar layout.
Moved album label rules out of PageHeader, bounded long album titles in App
and kept the active filmstrip item visible on resize. Updated component and
desktop tests, the guide, specification and acceptance criteria.

187 focused tests passed in 19 files. After adding a resize regression, all
17 PhotoViewer tests passed again. TypeScript, ESLint, formatting and diff
checks passed. Browser fixtures reproduced the 21 px album search at 761 px
and measured 165 px after the change. Checked expanded and collapsed layouts.

The default Windows debug executable was in use. An isolated desktop-test
build under `.context/adapt-test` passed the native viewer test and the page
header assertions, including intermediate widths. The separate photo checkbox
hover check timed out twice at `tests/desktop/page-chrome.e2e.mjs:271`.
The full spec remains red. Restored production output with `npm run build`
and passed `npm run release:check` with registry access. Resolve the hover
failure and run Windows and macOS CI before merge.

## 2026-12-20 — Simplify batch actions, Catalog and utility setup

BatchToolbar keeps the selected count and all-results scope visible, hides
unrelated actions during tagging and drops the disabled export placeholder.
CatalogOrganizer and MetadataExportPanel provide a direct jump to reviewed
export and omit empty selectors. UtilityWelcome, InspectionScreen, SyncScreen
and SnapshotWorkflow reduce repeated setup text and show relevant options
first. Updated component tests, guide, specification and acceptance criteria.
Native commands and approval requirements are unchanged.

130 focused tests passed in 15 files. All six CatalogOrganizer tests passed
again after adding the export focus assertion. TypeScript, focused ESLint,
Prettier and diff checks passed. Checked generated browser fixtures at
660×560 and 1180×780. The isolated Windows desktop-test build passed
utilities-scans and metadata-export with generated data. Restored production
output and passed release preflight. The prior hover failure remains open.
Full Windows and macOS CI are pending.

## 2026-12-20 — Typeset functional text and polish long disclosures

Raised small labels and counts to 12 px across navigation, browsing, filters,
albums, jobs, maps and storage. Kept the local Inter family. Updated viewer
fallbacks and retry buttons, separated comparison names from availability,
and constrained longer Map, Inspection, Duplicate Studio, Backup and Sync
explanations to 72ch. Updated ComparisonViewer and MapScreen tests, the
guide, specification and acceptance criteria. No native operations changed.

All 200 focused tests in 21 files passed. Impeccable reported no type
findings. Checked generated viewer, comparison and Backup fixtures at
660×560 and 1180×780. Windows viewer-controls and utilities-scans passed
with generated data. TypeScript, focused ESLint, Prettier, diff checks,
production build and release preflight passed. Vite still warns about large
chunks. The earlier page-chrome hover timeout remains open. Full Windows
and macOS CI and assistive technology checks remain pending.

## 2026-12-20 — Refresh the design guide and live panel

Refreshed DESIGN.md and .impeccable/design.json from the Chakra theme and
component recipes. Preserved the photo canvas direction, Cool neutral names
and flat workspace. Linked both references from docs/README.md. Documented
desktop and container sizing, disclosure widths, focus and selection states.

Parsed YAML and JSON, checked 19 colours against the theme, verified type
and component references, narrative agreement and local design links.
Rendered eight examples in isolated shadow roots in light and dark in
Chrome. The first render clipped the standalone batch toolbar. Using half
the preview viewport in place of half the app workspace fixed the clipping
on recheck. Prettier and git diff checks passed. Documentation only.
Native tests were not rerun and existing release gates remain unchanged.

## 2026-12-20 — Fix the core rename test timeout

Windows Foundation run 50616820134 timed out with nine completed moves
and a running worker. Both original controller cases passed in isolation
locally. Updated the test module in executor/rename_fixture/controller.rs
and the acceptance criteria. The 30-second stall clock now restarts only
when the durable move count advances. The isolated processes retain hard
limits of 90 seconds for stop/continue and 120 for forward/reverse.
The test polls the catalog less often and rereads final job state after
observing idle. Approval, recovery and identity checks remain intact.
Production code is unchanged.

On Windows the new elapsed-time regression and both controller scenarios
passed. The full core library run with all three CI features and four test
threads passed 548 tests with 14 ignored. Workspace Rust formatting and
core Clippy across all targets with those features and warnings denied
passed. Both hosted platforms must still pass before merge.

## 2026-12-20 — Verify the Jobs issue shortcut after tab changes

In Foundation run 50619851933 on macOS, Current Jobs showed its Details
button while the outgoing Past Jobs details were still present. Updated
JobsPage.test.tsx and the acceptance criteria to wait for tab selection
and removal of the previous details together. Returning to Past Jobs must
show the collapsed card without a third details request. No application
logic changed.

All 27 Jobs tests passed, along with ten extra runs of the failing case
and all 727 frontend tests across 113 files on Windows. Focused ESLint,
Prettier and diff checks passed. Fresh Windows and macOS CI is required
before merge.

## 2026-12-20 — Resolve PR conflicts with main

Merged `main` at `48befef` into `peachy-insect`. Resolved conflicts in the
acceptance tests, specification, implementation log, user guide, Jobs test,
LibraryMaintenance, MapScreen and Settings test. Preserved distinct changes
from both branches and included the incoming generated-rename controller
regression update. The design metadata merged without conflict.

All 75 focused UI tests passed in four files. TypeScript, focused ESLint,
Prettier, Rustfmt, JSON parsing and Git whitespace checks passed. `npm ci`
reported zero vulnerabilities. The focused Linux core test build was blocked
before execution by snapshot test imports whose helper is only compiled on
Windows and macOS. Current-head Windows/macOS native and transport CI remains
the required merge gate.

## 2026-12-20 — Save left and right rotation from the viewer toolbar

Added 90° turns to ViewerControls and PhotoViewer. Gallery, folder, map,
comparison, filmstrip and minimap views apply the saved orientation. Schema
18, catalog_metadata, portable export, the generated IPC bindings and page
transport retain per-source history and reject stale changes. Updated the
guide, specification, release status, acceptance criteria and ADR 0101.
Read only and Managed folders both use catalog saves. The requested Managed
file rewrite remains blocked by the preservation contract until exact-version
recovery, reviewed execution and native failure checks pass.

Passed 102 focused frontend cases and 88 Rust cases (two gated tests ignored).
The first Rust run exposed a schema 14 fixture querying the new table. The
fixture now checks the old location index directly before migration. The
Windows viewer-controls test verified both turns, thumbnail reopen and
generated source preservation. WDIO logged a hook error, JSON diagnostics
and a shutdown error despite passing. A Chrome fixture checked four widths
with and without Info. Types, lint, bindings, core Clippy, formatting,
documentation paths, whitespace, ordinary build and release preflight passed.
Vite warned about chunk sizes and React Doctor flagged PhotoViewer complexity.
Full Windows and macOS CI remains pending.

## 2026-12-20 — Preview bars, system actions and right-hand details

Redesigned PhotoViewer and ViewerControls around a filename header and a
full-width bottom bar. Added full screen, Open with, the requested More
options and Set as menus, slideshow, file facts, selectable local OCR and
percentage zoom presets. Info stays on the right at every width. Compact
controls wrap and keep 44 px bottom targets. Updated viewerMotion, minimap,
component tests and the shared desktop geometry assertions.

The Tauri viewer_actions adapters, IPC model and bindings, build files and
lockfile support bounded rotated PNG handoffs. External edits require Save As.
Delete and original-file rotation remain disabled by the preservation gates.
Updated the specification, user guide, acceptance criteria, architecture,
dependencies, release status, decision index and ADR 0102.

The final generated Windows viewer smoke passed five sizes with Info open
and closed, full screen, menu dismissal, OCR result or language diagnostic,
zoom, rotation, reopen and source verification. Chrome fixture checks covered
nine widths including the compact toolbar. The latest viewer run passed 125
focused frontend cases and the native bounded PNG test passed. TypeScript,
ESLint, bindings drift, shell Clippy, Rustfmt, the ordinary build, 15 policy
tests and release preflight passed. Vite reported large chunks. Clipboard,
printing, external apps, sharing and system picture changes used mocks or
were not exercised against live devices. macOS and complete two-platform
CI remain pending.

## 2026-12-20 — Merge peachy-insect into pretty-wolverine

Fetched and fast-forwarded through 9e4bf97, then 70a4ba0. Restored the
in-progress changes and resolved conflicts in the shell, bindings, tile,
map, viewer, tests and docs. Kept the incoming video player and filmstrip
behaviour alongside catalog rotation. Regenerated IPC types, retained both
implementation histories and renumbered the rotation decision to 0101.
The first combined run exposed the renamed smallerPreview prop. Fixed the
fixture and reran its tests. The incoming Jobs tests passed all 27 cases.
The combined core run passed 67 cases including the updated generated
rename controller, migration recovery, metadata and geography. Two Windows
library cases passed for preview reuse and stale or disconnected video reads.
Prettier, 174 local documentation links and Git whitespace checks passed.
No unmerged paths remain. Full GitHub CI is still required before merge.

## 2026-12-20 — Merge main and repair the Foundation viewer checks

Merged main at 3257eb9 into PR #38. Its tree matched the earlier peachy-insect
parent, so resolving the squash conflicts preserved the viewer changes.
Reproduced the macOS menu timing failure in PhotoViewer tests for More
options, Open with and Zoom. PhotoViewer, ViewerHeader and ViewerControls
now keep shortcuts inside an open menu while focus moves. The foundation
and viewer-controls desktop specs share a focus check that respects the
WebView's keyboard focus indicator. The former records the opening photo
immediately and the latter checks that Escape leaves it open before OCR.
Updated the specification and acceptance criteria.

All 33 viewer and motion tests, focused ESLint, the production build and
release preflight passed. Vite reported large chunks. A running development
app locked the usual Windows executable during Cargo's final copy. The
generated-fixture viewer-controls test passed using the freshly linked
desktop-test binary under a separate name. The app stayed open. Full
Windows and macOS Foundation CI remains the merge gate.

### 2026-12-20 — Stabilize the Foundation clipboard and zoom checks

The Windows job on 5ef0747 still showed the first clipboard confirmation
after the test reopened More options. The PhotoViewer tests now wait for
the previous menu to unmount before selecting a new clipboard or zoom
action. They verify both clipboard writes in order and reject extra writes.
All 33 focused tests passed. The two affected cases also passed with 19
additional repeats each. TypeScript, focused ESLint, Prettier and Git
whitespace checks passed. The new commit still needs both native CI jobs.

## 2026-12-20 — Full screen reminder, preview colours and development scans

PhotoViewer and ViewerHeader show a three-second Esc reminder on successful
full screen entry and keep keyboard focus in the viewer. Escape dismisses
menus first, then exits full screen with the current details panel intact.
ViewerControls and the header share the sidebar background and theme-aware
controls. Updated the viewer tests, user guide, spec and acceptance checks.

Native startup in main.rs and catalog_startup.rs now gives debug worktrees
one local catalog and preview cache per OS account. Development documents
the new location and one-time scan. Existing worktree data stays in place.
Release and desktop-test paths are unchanged.

On Windows, 43 frontend cases, six catalog startup tests and the generated
viewer-controls desktop spec passed. Checked the full screen screenshot,
Escape and both themes. TypeScript, ESLint, desktop Clippy, production
frontend build and release preflight passed. React Doctor reported no new
findings. Vite warned about large chunks.

The generated windows_library test reopened the same photo and preview
bytes without another job. Its Clippy check, formatting, documentation paths
and Git whitespace checks passed. No personal catalog was opened. A two-worktree
launch in an isolated account and macOS verification remain untested locally.
Full Windows and macOS CI is required before merge.

## 2026-12-20 — Include MOV in new scans

Added `mov` to the Rust discovery preset and regenerated the TypeScript
bindings. Existing preferences and library filters stay unchanged. Kept
same-stem MOV companions in metadata export inventories. Updated the spec,
guide, acceptance criteria, filter, preferences, RootSetup, Foundation and
Windows scan tests for the 36 extensions.

Passed 52 frontend tests, 18 core tests and two Windows library tests,
including uppercase MOV discovery with unchanged source bytes. Bindings
verification, lint, Clippy, formatting, Git whitespace checks, frontend
build and release preflight passed. Vite warned
about large chunks. Full Foundation and macOS checks remain for CI.

## 2026-12-20 — Run independent Foundation checks in parallel

Investigated slow GitHub checks. [Foundation run 50636810549](https://github.com/gil00pita/Stillharbour/actions/runs/50636810549)
took 53 minutes. The macOS core unit tests alone took 21 minutes. Split
`.github/workflows/check.yml` into workspace, quality, preservation and
desktop jobs per platform. Keep the required check names, unfiltered workspace
tests, explicit recovery cases, evidence paths and separate transport workflow.
Each suite uploads under its own job ID. The workspace uses the previous
native dependency cache. Parallel jobs use more runners.

Updated package scripts, the Rust check dispatcher, development and dependency
docs. Pinned the existing yaml package directly for the new workflow tests.
On Windows, Actionlint 1.7.12 passed. Local shell simulations accepted only
all-success among 256 result combinations per gate. Checked the original
workflow commands and evidence paths and simulated Rust argument dispatch.
The frontend checks passed 764 Vitest and 17 policy tests. Both Clippy modes,
rustfmt, bindings, production frontend build, release preflight, npm audit,
lockfile dry run, formatting and Git whitespace checks passed. Vite warned
about large chunks.

The full Rust, recovery, desktop and transport suites were not rerun locally.
Measure elapsed and queue times on GitHub. Both platforms and both transport
jobs must pass before merge.

## 2026-12-20 — Resolve PR #39 conflicts with main

Merged main at efadc78 after the PR #38 squash. Kept the viewer, development
catalog, MOV and CI changes, both log histories and main's clipboard and zoom
assertions. Removed an automatic duplicate of the viewer dependency notes.
The merged PhotoViewer tests timed out waiting for two menus to unmount.
Both passed alone. Flushing pending timers before restoring the real clock
lets jsdom finish the render frame needed by later menu tests.

All 35 viewer and motion tests passed. Seven related cases passed three more
runs. TypeScript, focused ESLint, Prettier, Actionlint, both workflow tests
and Git whitespace checks passed. Full current-head CI remains required.

## 2026-12-20 — Improve Jobs card readability

Audited the supplied scan and queued thumbnail example. Updated JobCard,
JobsPage and ScanJobProgress to group timing with the task, distinguish
processed totals from results, omit all-zero queued summaries and put
filter feedback below the controls. Kept retry scope beside its action.
Updated JobsPage tests, the user guide, specification and acceptance checks.
No native commands or job state transitions changed.

TypeScript, ESLint, 90 focused tests, Prettier and Git whitespace checks
passed. React Doctor reported no new findings against HEAD. Generated
Chrome previews covered both themes and widths of 340, 460 and 936 pixels
without horizontal overflow. These were browser checks with mocked data.
Native Jobs and full Windows and macOS CI remain pending before merge.

## 2026-12-20 — Bring in wet-fox

Fast-forwarded shaggy-stingray to wet-fox at `e2e420e` for the viewer,
development catalog and MOV changes. Kept both entries at the conflicting
end of this log and verified all eight uncommitted Jobs edits against the
saved patch. All 81 JobsPage, ScanJobProgress, PhotoViewer and RootSetup
tests passed, as did Git whitespace checks. Native and full CI checks remain
pending.

## 2026-12-20 — Merge wet-fox at bf05482

Fetched and merged the Foundation workflow and viewer test updates into
shaggy-stingray, retaining the Jobs changes from 91c9526. Combined both
histories in this log, the only conflict. All 17 release and workflow tests
and 81 JobsPage, ScanJobProgress, PhotoViewer and RootSetup tests passed.
Git whitespace checks passed. Full two-platform CI remains pending.

## 2026-12-20 — Fix the Windows migration test timeout on PR #39

In [windows-workspace](https://github.com/gil00pita/Stillharbour/actions/runs/50658508780/job/156315834978),
one migration child exceeded 10 seconds. The original test passed alone on
Windows. A temporary 11-second delay before opening the first generated
catalog reproduced the timeout in 10.24 seconds. With a 60-second per-child
limit, all 45 cases passed with the same delay in 24.24 seconds.

Removed the delay. The test in catalog.rs now identifies the schema and
crash point on timeout or unexpected exit. Kept the required exit code,
SQLite recovery and backup assertions. Updated acceptance criteria.
Production migration logic and timeouts are unchanged.

The undelayed test passed in a four-thread Windows core run with all three
CI features. The remaining core tests were still running at push time.
Core all-target Clippy with warnings denied, rustfmt, Prettier and Git
whitespace checks passed. Both platforms need fresh CI results.

## 2026-12-20 — Stabilize activation and photo selection on PR #39

The four-thread Windows core run at 70fc84e finished with 553 passes and
14 ignored. The migration test also passed in [Foundation CI](https://github.com/gil00pita/Stillharbour/actions/runs/50661156746).
That run failed during Windows catalog activation setup and macOS photo selection.

With 12 Windows test threads, two activation fixtures failed on the second
local run, one at the same initialization step as CI. A Windows test guard
now isolates generated activation scenarios across the credential, session,
restart and retained snapshot tests. Each still uses the real OS store,
child processes where applicable and the same safety assertions. Production
code and suite membership are unchanged. Eight consecutive 12-thread
catalog restore runs then passed all 20 default cases each time.

The macOS screenshots showed 9 photos at menu open and 20 after resize.
The page-chrome fixture now waits for the gallery count and preparation
banner to agree with native status. Updated the readiness tests, diagnostic
receipt, acceptance criteria and development guide.

All 16 readiness tests, focused ESLint, Prettier, Git whitespace checks,
rustfmt, core Clippy, the instrumented Windows build, production rebuild
and release preflight passed. The local
desktop window did not receive native hover in three runs. An isolated
diagnostic without that setup passed selection, hit testing and header
geometry. Both target platforms still need full CI with hover coverage intact.

## 2026-12-20 — Merge main into shaggy-stingray

Merged origin/main at 9ecb306 and combined both histories in this log.
Verified that the Jobs source stayed unchanged and the Rust and desktop
tests matched main. All 53 JobsPage, ScanJobProgress and photo controls
readiness tests passed, along with Git whitespace checks. Native and full
two-platform CI checks remain pending.

## 2026-12-20 — Start broader video compatibility

Planned discovery, posters, playback and performance in
[ADR 0103](decisions/ADR-0103-video-compatibility.md). Added M4V, 3GP
and 3G2 to new scan defaults. Updated the Rust filter, storage, metadata
export inventory, media worker, playback types, bindings, frontend video
classification and tests. Stored filters and same-stem companion handling
stay intact. Added six generated clips and updated the guide, spec, format
limits, dependencies, development and acceptance checks.

Added the fixture-only FFmpeg feature, C adapter, Rust worker commands,
Windows SDK runner and release guard test. The pinned Windows x64 build
read HEVC MOV, H.264 MKV and VP9 WebM metadata and decoded real frames,
including a 640 × 480 to 256 × 192 preview. The tests rejected playlist
and truncated input and checked source bytes. No personal library was used.

Passed 95 frontend tests, 31 focused core tests, four Windows library
tests, two FFmpeg tests and 17 release and dependency checks. ESLint,
Rustfmt, default and probe Clippy, bindings drift, frontend build, release
preflight, fixture hashes, documentation paths, Prettier and Git whitespace
checks passed. Vite warned about large chunks. The FFmpeg build is for
generated fixtures only. Production integration, playback fallback, macOS,
packaged desktop verification and full CI remain open.

## 2026-12-20 — Exercise HEVC through the gallery cache

Continued [video compatibility](decisions/ADR-0103-video-compatibility.md)
in the Windows fixture build. Updated the Rust video reader, FFmpeg C
adapter and library cache and metadata policies. The supervised worker
checks the selected track and first sample, shares the ISO read budget and
applies quarter turns once. HEVC metadata cannot authorize playback.
Added a generated portrait MP4, worker and catalog tests, and updated
the fixture instructions, spec, acceptance checks, format guide and ADR.

Passed 15 default core tests, five Windows library tests, nine core tests
with the probe feature, five tests through the pinned SDK runner and 17
release and dependency checks. The fixture catalog retained metadata for
a damaged frame, reused cached thumbnails after reopening and rejected a
stale revision after replacement. Rustfmt, both Clippy configurations,
bindings drift, release preflight, fixture hashes, local documentation
links, Prettier and Git whitespace checks passed. Only disposable generated
media was used. Shipping still requires reviewed minimal SDKs, licensing
review, macOS and packaged Windows evidence and full CI. Playback fallback,
10-bit and HDR rendering remain open.

## 2026-12-20 — Extend the gallery experiment to MKV, WebM and Main 10

Continued [video compatibility](decisions/ADR-0103-video-compatibility.md)
in the Windows fixture build. Updated the scanner, catalog, cache policy,
Rust file worker and C adapter. Added a bounded EBML header reader, six
generated clips and worker and catalog tests. Updated the fixture guide,
spec, acceptance checks, development instructions, format guide and ADR.
Explicit filters now exercise H.264 and HEVC in MKV and VP8, VP9 and AV1
in WebM. Rescans refresh media eligibility while retaining asset identity.
The default video preset and playback authorization remain unchanged.

The HEVC Main 10 test produced an 8-bit thumbnail from BT.709 SDR.
Verified the decoded transfer tags on the generated PQ and HLG clips.
Both kept metadata, reported an HDR error and left no cached thumbnail.
The catalog tests checked swapped suffixes, malformed inputs, reopened
previews and unchanged source bytes using only disposable fixtures.

Passed 25 default core tests, 26 probe core tests, five Windows library
tests, eight tests through the pinned SDK runner and 17 release and
dependency checks. Rustfmt, default and probe Clippy, bindings drift,
release preflight, all 16 fixture hashes, documentation links, Prettier
and Git whitespace checks passed. HDR tone mapping, playback fallback,
minimal reviewed platform builds, licensing review, packaged Windows and
macOS checks and full CI remain open.

## 2026-12-20 — Extend video compatibility through the Windows fixture gate

Continued the [video plan](decisions/ADR-0103-video-compatibility.md) through
the remaining local checks. Updated the Rust ISO reader, catalog policy,
playback service, IPC bindings, Tauri dispatch, video viewer, Info and Jobs.
The ordinary build shows known ISO audio codecs and checks source access
after playback errors. It retains the six default video extensions and
rejects conversion. Existing v1 records still permit playback during the
transition to v2 metadata.

In the isolated worker and C adapters, added ten generated container
fixtures, BT.2020 PQ and HLG previews and opt-in, session-only MP4 copies.
The worker remuxes compatible tracks or converts eligible short SDR clips.
The single 16 MiB cache rechecks the original on every request. Updated
the test suites, fixture recipes, SDK runner, benchmark, ADRs, specification,
acceptance criteria, format guide, dependency inventory and release notes.
All media work used generated inputs and temporary libraries.

Passed 33 focused default core tests, 28 probe core tests, 11 Windows
library tests (one manual scan timing test ignored), two media process
tests, one Tauri range test and 73 frontend tests. The pinned SDK runner
passed 12 integration tests and repeated two worker limit tests. It
verified seeking across 19 playback copies, packet preservation, the
decoded 440 Hz tone, cancellation and rejection of stale sources.
The Windows instrumented media test passed after rebuilding the ordinary
worker, including AAC in Info, MP4 seeking and the AVI fallback. The 4K
comparison produced identical CPU and GPU frame hashes. See ADR 0103
for timing and working sets. The production frontend build passed with
the large chunk warning. All 17 release policy tests, release preflight,
both Clippy configurations, Rustfmt, TypeScript, bindings drift, focused
ESLint, Prettier, fixture hashes, local links and Git whitespace passed.

The SDK includes networking and remains excluded from production. Reviewed
minimal Windows and macOS builds, licensing and notices, packaged checks,
device samples, audible output, longer clips, battery measurements and
full two-platform CI remain open. No release or preservation gate changed.

## 2026-12-20 — Fix the PR 40 quality checks

Both platform jobs stopped when Prettier parsed the generated camera
transport stream as TypeScript. ESLint reproduced the same error locally.
Updated `.prettierignore`, `eslint.config.js` and the development guide to
exclude only `crates/core/tests/fixtures/generated-camera.mts` from those
two tools. The fixture and media tests are unchanged. Repository-wide
formatting and lint passed. Verified that both tools still check other
`.mts` paths, the fixture SHA-256 matches its inventory and `git diff --check`
passes. The full frontend suite and both platform workflows remain to be
verified on the PR.

## 2026-12-20 — Handle a busy APFS fixture during PR 40 cleanup

The preceding fix passed both GitHub quality jobs, all 778 local frontend
tests and the local workspace Rust lint check. The macOS preservation
artifact from [run 50679762317](https://github.com/gil00pita/Stillharbour/actions/runs/50679762317)
showed a valid cross-volume copy receipt followed by a busy detach (exit
16). Updated `scripts/cross-volume/macos.py` to retry only that error with
bounded delays, check image and attachment identity before each attempt,
and verify detachment before removing the generated image. An unresolved
failure retains the image and fails the job. Production behavior is unchanged.

Added six simulated cleanup tests in `scripts/cross-volume/test_macos.py`,
included them in the preservation workflow and updated the development
guide. All six tests and 17 release checks passed locally on Windows.
Prettier and Git whitespace checks passed. Actual APFS cleanup and full
two-platform verification require the new GitHub run.

## 2026-12-20 — Use a funnel for Filter on Photos

Updated LibraryHeader to pass a funnel to FilterButton on Photos only.
Other pages keep the sliders icon. Updated the header test, specification
and acceptance checks. All 21 LibraryHeader, FilterPanel and StorageExplorer
tests passed, along with typecheck, lint, Prettier and `git diff --check`.
Native UI checks were not run. Both platform CI runs remain required before merge.

## 2026-12-20 — Close Filters with an X

Replaced the shared FilterSidebar Close text with one X and retained the
“Close filters” accessible name. Updated the sidebar test, specification and
acceptance checks. All 20 FilterSidebar, FilterPanel and StorageExplorer tests
passed, as did typecheck, lint, Prettier and `git diff --check`. Native UI
checks were not run. Both platform CI runs remain required before merge.

## 2026-12-20 — Open photo filter calendars on click

Replaced the two native date inputs in FilterFields with a private FilterDate
component using Chakra DatePicker and `openOnClick`. Kept the calendar inside
the modal, preserved partial edits and added date validation in FilterPanel
using `parse-filter-date.ts`. Map filters are unchanged. Updated FilterPanel
tests, the specification, user guide and acceptance checks.

All 38 focused tests, typecheck, lint, Prettier and `git diff --check` passed.
An isolated Chrome fixture covered typing, keyboard dismissal, calendar
navigation and Apply at 1050×760 and 480×560 across light and dark themes.
Native desktop verification and both platform CI runs remain pending.

## 2026-12-20 — Filter Photos by file size and star rating

In FilterFields, replaced the byte inputs with FileSizeRange and the rating
menu with MinimumRating. The slider starts in MB, uses decimal units and
retains exact limits through unit changes. The five stars set an inclusive
minimum. Updated FilterPanel, its tests, the specification, user guide and
acceptance checks. Scan settings are unchanged.

All 47 focused tests, typecheck, lint, Prettier and `git diff --check` passed.
An isolated Chrome fixture exercised keyboard adjustment, dragging both
handles, switching to GB and applying four stars. Checked light and dark
layouts at 1050×760 and 380×560 respectively. Native desktop checks and
both platform CI runs remain pending.

## 2026-12-20 — Match thumbnail job controls

In JobsPage, replaced the square on Cancel thumbnails with a slashed circle
and matched Pause using a circled pause icon and the same button styling.
Resume and scan controls are unchanged. Updated the JobsPage test,
specification and acceptance checks. All 38 focused tests, typecheck, lint,
Prettier and `git diff --check` passed. An isolated Chrome fixture confirmed
matching colours, borders, height and icon size in both themes. Native
desktop verification and both platform CI runs remain pending.

## 2026-12-20 — List Library and Sort choices as radio cards

FilterFields now uses FilterCardList for both groups in Photos filters.
Shared the five choices through SortControl and kept the Text list dropdown.
Updated FilterPanel tests, Foundation desktop selectors and visibility checks,
the specification, acceptance checks and user guide. Disabled container
containment on these lists after Chrome collapsed the Library group on selection.

All 44 focused tests, typecheck, lint, Foundation script syntax, Prettier
and `git diff --check` passed. Isolated Chrome checks covered clicks, arrow
keys, reset, Apply and long labels at 1050×760 and 380×560 across both themes.
Native Foundation execution and both platform CI runs remain pending.

## 2026-12-20 — Show the Photos total and make size and tag filters easier to use

LibraryScreen now passes the applied query total to LibraryHeader. Photos
shows the formatted count when available, including zero. FilterPanel drops
the repeated summary. Moved FileSizeRange above the active chips and card
lists and thickened its track so both handles are visible on opening and
stay in place during a drag. FilterFields uses Chakra Tags Input in FilterTag.
It accepts one exact tag per catalog query and keeps album source tags fixed.
Updated the specification, guide, acceptance criteria, component and failure
tests, and the Foundation, page chrome and control consistency desktop checks.

All 87 focused tests, typecheck, lint, syntax checks for the three desktop
scripts, Prettier and `git diff --check` passed. Isolated Chrome checks covered
the heading at widths of 660, 761 and 1180 pixels, slider visibility and
dragging, unit changes, tag entry, removal, Escape, Apply, dates and radio
cards across light and dark layouts. Native desktop execution and both
platform CI runs remain pending.

## 2026-12-20 — Review flag segments, filter switches and ranked tag suggestions

FilterFields uses SegmentedControl for Review flag and FilterSwitch for
the four binary options. Similar groups stays disabled. FilterSidebar keeps
a stable scroll container so draft chips do not move focus off screen.
FilterTag combines Chakra Tags Input and Combobox to show the five most-used
matching tags with counts. The new read-only catalog metadata query ranks up
to 10,000 labels by distinct photo and video count, including missing media.
The field filters that list locally and still accepts one typed tag if lookup
fails. Updated the Rust model, handler, tag query and tests, binding exporter,
generated types, FilterPanel and empty library tests, Foundation desktop
checks, specification, acceptance criteria and user guide.

All 92 focused frontend tests and 24 Rust catalog metadata tests passed.
TypeScript, lint, the frontend build, bindings drift check, core library
Clippy, Rust formatting, Foundation script syntax, Prettier and
`git diff --check` passed. Vite warned about large chunks. Isolated Chrome
fixtures covered pointer and keyboard use, compact scrolling, popup dismissal,
saved tag removal and Apply across both themes. Native desktop execution
and both platform CI runs remain pending.

## 2026-12-20 — Put active filters above File size

Moved ActiveFilters to the top of FilterPanel. FileSizeRange keeps live
labels while dragging and refreshes the chips on release to avoid moving
the slider under the pointer. Updated FilterFields spacing, FilterPanel
tests, the specification, acceptance criteria and guide.

All 52 focused tests, typecheck, lint, Prettier and `git diff --check`
passed. Isolated Chrome checks verified chip order and wrapping at
1050×760 and 380×560, removal, reset, keyboard adjustment, drag stability
and scroll position. Native desktop execution and both platform CI runs
remain pending.

## 2026-12-20 — Load prepared Photos thumbnails faster

Updated the library service, store and rendition jobs to reuse computed
cache keys and record gallery use once per batch. PNG reads still check
ownership and size. The previews hook now displays each completed batch
and ignores superseded responses. Added service and hook regressions,
a Windows library timing probe and updates to the spec, acceptance criteria,
architecture, guide and development instructions.

On Windows the median native lookup and 32 serial cached reads took
127.811 ms before and 19.101 ms after, with an 18.797 ms repeat. Each
run used 11 passes over generated JPEGs in a reopened temporary catalog
and verified unchanged originals. This excludes the page query and WebView
rendering. In isolated Chrome with simulated responses, 64 of 96 tiles
appeared while the second batch was held, then all 96 appeared.

Passed 103 frontend tests, 33 Rust unit tests, five Windows integration
tests, typecheck, lint, core and Windows test Clippy, the default worker
rebuild, Rust formatting, Prettier, local documentation path checks and
`git diff --check`. The 256 MiB limit still allows eviction. Native WebView
timing and Windows and macOS CI remain pending.

## 2026-12-20 — Live photo filters and Select all on the bottom toolbar

Updated FilterPanel, FilterSidebar, FilterFields and FilterTag to show
current filters beside Reset, coalesce typing and dragging for 180 ms
and keep invalid dates out of gallery requests. Removed Library availability
and selection from photo filters. Storage Explorer keeps its draft. App
and LibraryScreen retain Settings access and allow thumbnails to load
while filtering. BatchToolbar adds labelled icons and Select all in selection
mode. The library controller and PhotoCollection mark loaded matches only
at the confirmed catalog revision. Updated component and controller tests,
Foundation desktop scenarios, the spec, acceptance criteria and guide.

Passed 133 focused tests, typecheck, lint, frontend build, Foundation script
syntax, Prettier, local documentation paths and `git diff --check`. Vite
warned about large chunks. Isolated Chrome checks with a simulated catalog
covered live results, empty results, chip removal, reset and selecting all
23 filtered matches at 1180×780 and 660×560 across light and dark themes.
Native desktop execution and both platform CI runs remain pending.

## 2026-12-21 — Fix Escape during tag suggestion startup on PR #41

The [macOS quality job](https://github.com/gil00pita/Stillharbour/actions/runs/50766786762/job/156659377160)
failed when the Tag list appeared before its Escape listener was ready.
FilterTag now closes an open list on input capture and preserves the next
Escape for the dialog. Holding animation frames in FilterPanel tests
reproduced the failure before the fix. Updated the acceptance criteria
and development notes. The workflow and its required checks are unchanged.

On Windows, both keyboard cases and `npm run check:frontend` passed with
809 Vitest cases and 17 policy tests. Isolated Chrome checks confirmed
focus, typed text, dialog dismissal and keyboard selection with normal
and delayed frames. Prettier and `git diff --check` passed. The next gate
is the new GitHub run on Windows and macOS.

## 2026-12-20 — Redesign all six Utilities pages

Audited Utilities with Impeccable (13/20 before changes). The request gave
setup and results equal priority and kept applicable settings visible.
Updated the inspection screens, Duplicate Studio, Integrity findings,
Storage explorer, Structure Formatter, snapshot and Sync components and
their tests. Added `src/utils/focus-utility-section.ts` for keyboard navigation
between settings and results. Kept the full-width Storage report, independent
catalog recovery and protected password controls. Updated the specification,
acceptance tests and user guide. No native operations or safety gates changed.

On Windows, 141 focused tests in 17 files, changed-source ESLint and the
utility scans, Storage explorer and Structure Formatter desktop specs passed
with disposable fixtures. The ordinary build and release preflight passed
after the instrumented build. Vite still warned about large chunks.
Checked all six pages with browser fixtures in light and dark modes at
1180×780 and 660×560. The detector sampled hover and focus states within its
time limit. Backup and Sync retain the desktop heading scale despite a
type-size advisory. Prettier and Git whitespace checks passed. Both-platform
CI is still required before merge. Native macOS and packaged release checks
remain outstanding.

## 2026-12-21 — Bring the latest Photos changes into the Utilities worktree

Fast-forwarded to `photos-settings-icon-to-filter` at `f27d7d2` and kept
the pending Utilities edits. Preserved both additions to this log and
verified the original Utilities changes in the spec, guide and acceptance
tests. Typecheck, 69 focused frontend tests and `git diff --check` passed.
Native checks were not repeated for this integration. Both-platform CI
remains required before merge.

## 2026-12-21 — Remove the Structure Formatter example panel

Removed the requested side panel, its styles and its automatic sample
requests from Structure Formatter. OrganizationPresets now fits two
illustrated folder choices across a wide editor and one in a narrow editor.
Kept the explicit catalog preview and all execution gates. Updated the
component and desktop tests, specification, acceptance criteria, development
notes and user guide.

All 59 focused frontend tests and changed-file ESLint passed. Checked the
dark layout with browser fixtures at 1718×1360, 1180×780 and 660×560.
Windows locked the default executable while the development app was open.
The Structure Formatter desktop spec passed with a separate instrumented
build and generated library. The ordinary build, release preflight, Prettier
and Git whitespace checks passed. Vite warned about large chunks. Native
macOS and both-platform CI remain pending.

## 2026-12-22 — Simplify every Utilities page

The owner requested a second pass with less explanatory text. Used Impeccable
to review all six pages. Removed introductory blocks and repeated guidance.
Kept settings, blocking reasons and safety decisions visible. Scope help and
technical scan details now open on demand. Updated InspectionScreen, its
choice controls, Duplicate Studio, Integrity findings, Storage explorer,
Structure Formatter, Backup, Sync and their component and desktop tests.
The formatter shows seven distinct date layouts with inline paths. The two
month options produced the same folder path once naming was independent.
Storage uses the full map until selection. Setup and report navigation scrolls
only the content pane. No backend, preservation or execution gates changed.

Updated the spec, acceptance tests, development notes and guide. Fast-forwarded
the earlier Photos integration to the last local `photos-settings-icon-to-filter`
commit `9f38dce` with all Utilities edits preserved. The remote branch was gone.

All four focused Windows desktop specs passed in an isolated instrumented
build with generated data before the independent tag suggestion change.
They covered Structure Formatter, duplicate options, utility scan lifecycle
including Backup focus and Sync comparison, and Storage explorer. The
embedded driver's pointer simulation interfered with a focus assertion.
The test now activates the focused DOM button directly. Edge browser checks
with simulated IPC exercised pointer navigation and 24 setup, form and result
views at 1180×780 light and 660×560 dark. Narrow Integrity and Sync tables
scroll horizontally. The full Foundation spec was syntax checked only.
After integrating Photos, 184 focused Vitest cases in 19 files passed.
Changed-file ESLint, typecheck, production build, release preflight,
Prettier and Git whitespace checks passed. Vite warned about large chunks.
Native macOS, both-platform CI and packaged release checks remain pending.

## 2026-12-22 — Rework Utilities using Mobbin and the owner's colour reference

The owner asked for a fresh Impeccable review using Mobbin, then supplied a
reference for the palette and requested a flat look without shadows.
Restructured all six Utilities around folder choices, compact settings and
file evidence. InspectionScreen adds multi-library selection, four visible
Integrity checks and a labelled Scan settings button for Storage reports.
UtilityNavigation tracks the section in view. UtilityTable keeps each file
with its labelled fields at narrow widths. Updated Structure Formatter's
pattern picker, Backup profile controls, Sync folder pair, report layouts
and the related component and desktop tests. No example panel or sample
requests returned. Backend behaviour and preservation gates are unchanged.

Scoped blue actions, pale fills and dark equivalents to Utilities through
App, the shared utility components and semantic tokens. The palette also
applies to preset and simulation dialogs, Storage filters and scan history
outside the main shell. The folder artwork is original inline SVG. Updated the design notes, spec, acceptance tests,
development instructions and guide. No reference images ship with the app.

All 185 focused Vitest cases in 19 files passed after the indexed count
test was updated to check which library each count describes. All four
focused Windows desktop specs passed with generated fixtures in an isolated
instrumented build. They cover Structure Formatter, duplicate controls, scan
lifecycle including Backup and Sync, and Storage explorer. Edge checks with
simulated IPC covered 48 views at 660×560 and 1180×780 in both appearances,
including keyboard navigation and scroll position. No rendered shadows
were detected in those views. An independent Impeccable review accepted
the 24 light desktop and dark compact captures. The local comparison viewer
loaded those 48 current and 24 previous views. A follow-up check caught
neutral buttons on dialogs mounted outside the shell. After consolidating
a duplicate style key flagged by TypeScript, browser checks confirmed the
preset button matches the preview action in light and dark modes and has
no shadow.

Chakra type generation, changed-file ESLint, typecheck, Foundation syntax,
Prettier, Git whitespace checks, production build and release preflight passed. Vite warned about large
chunks. Full Foundation execution, native macOS, both-platform CI and
packaged release acceptance remain pending.

## 2026-12-23 — Apply the Utilities palette throughout Stillharbour

The owner requested the same shadow-free style on every page through the
Chakra theme and recipes. Replaced the Utilities-only shell and portal
overrides with shared colours, semantic roles and radii in `src/theme`.
Updated the Button and SegmentedControl recipes and registered shared Menu
and Tabs slot recipes. Applied the roles to setup, navigation, library
views, viewer controls, dialogs, Jobs, Settings and all six Utilities.
Reused the folder illustration, condensed the empty album view and kept
one New album action. The offline map now repaints when appearance changes
without resetting the viewport. Preserved high-contrast photo controls,
category colours and the owner's logo. No native operations changed.

Updated DESIGN.md, the Impeccable design data, the specification,
decisions, acceptance criteria and development guide. Updated App,
AlbumsPage, Basemap and desktop appearance checks. A first test run exposed
a missing map mock method. After the fix, all 810 frontend tests passed.
After the final palette and empty-state edits, 135 tests in 12 affected
files passed, including the new empty-album case. The lowest calculated
contrast across the checked pairs was 5.08:1 for text and 3.21:1 for
control borders.

Windows tests used an isolated instrumented Tauri build and generated
libraries. The appearance, control consistency, viewer controls, display
menu, Albums, Map, Jobs, Utilities scans, Structure Formatter and Storage
Explorer specs passed. The page-chrome hover case timed out twice waiting
for native pointer hover at line 280. Its assertion remains intact. A
separate Edge run with simulated IPC passed hover reveal and dismissal,
keyboard focus, selection and the photo context menu in both appearances.

A local Windows walkthrough checked the shared canvas and active navigation
colour across 12 destinations in light and dark mode. No rendered box
shadows or horizontal document overflow were detected. The offline preview
loaded all 26 native screenshots, including both welcome screens. The
final build passed the walkthrough and six rerun specs covering appearance,
Albums, Storage, Map, Structure Formatter and Utilities scans.
Chakra type generation, changed-file ESLint, TypeScript, Prettier, Git
whitespace checks, production build and release preflight passed. Vite reported large chunks. The native hover
case, full Foundation run, macOS desktop validation and both-platform CI
remain open before merge.

## 2026-12-23 — Show ordinary Windows paths across the app

The owner reported `\\?\E:\2011` in the interface. Reused `folderDisplayPath`
in library and job details, scan findings, comparison and snapshot views,
copy and organization reviews, exports and restore screens. Formatted
Storage and duplicate search labels, tooltips and accessible names. Storage
now splits the root and file in the same display format before deriving
breadcrumbs. Native locators, saved bindings, raw comparisons, operation
inputs and device namespaces are unchanged. Updated the specification,
acceptance criteria and development guide.

Added InspectionScreen, SyncScreen and StorageExplorer coverage for drive
and UNC paths, mixed root and finding formats and unchanged selection
IDs. All 812 frontend tests passed with four VM thread workers. Edge with
simulated IPC checked visible text, titles and accessible labels in Settings
and all six Utilities. A missing date bucket response in the test harness
initially triggered a notice. The corrected walkthrough passed without it.
TypeScript, changed-file ESLint, Prettier, Git whitespace checks, production
build and release preflight passed. Vite warned about large chunks. Native
desktop suites and both-platform CI remain pending for this display change.

## 2026-12-23 — Repair PR #42 checks

Investigated [Foundation run 51371379620](https://github.com/gil00pita/Stillharbour/actions/runs/51371379620).
Updated the npm manifests and [dependency notes](DEPENDENCIES.md) for the
two WebdriverIO parser advisories. The private `scripts/domutils-compat`
adapter restores the selector predicate removed by domutils 4. Added ESM
and CommonJS coverage to the dependency tests. Anchored the app shell to
the viewport after focus navigation moved the Sync header offscreen in
WKWebView. Desktop tests now check the ordinary Windows drive spelling
and verify the Storage root map after its breadcrumbs unmount. Added the
same return journey to the StorageExplorer component test.

A clean Windows install passed npm audit at the low threshold. Node 24
with npm 11.16.0 also passed the lockfile dry run, audit and all ten
dependency tests. All 812 frontend tests and 18 release and dependency
checks passed. ESLint, TypeScript, production build, release preflight and
Git whitespace checks passed. Vite warned about large chunks. Prettier
passed after excluding one ignored local Impeccable audit report.
Windows utility scans, Storage and library maintenance passed with
generated fixtures. The first Foundation run lost its driver connection.
The dedicated-port retry passed all nine Windows cases, including the
destination path check. The 16 macOS cases were skipped on Windows.
GitHub reported no available runner for the original macOS preservation
job. Both platform gates remain required before merge.

## 2026-12-23 — Replace the Jobs page with inline progress and Activity

Implemented the [Activity plan](ACTIVITY_PLAN.md). App, ActivityButton and
ActivityDrawer keep the current page mounted and show recent tasks by local
start date. PreparationBanner expands concurrent work. Settings now hosts
ThumbnailJobAction under Preview cache. InspectionScreen and DuplicateStudio
keep active work above reports. SyncScreen shows one live comparison with a
single cancel action and clears the running state on cancellation. Sync
comparison reports remain in Sync, outside the library status count.
Updated navigation messages in FolderExplorer, VideoPlayer, VerifiedCopyWorkflow
and native library service and playback code. Updated component and desktop
tests, the guide, spec, acceptance and development notes, index and video ADR.
No new native commands, file operations or release permissions.

The first frontend run caught an obsolete Storage assertion. The first Windows
run caught a tall badge. Corrected both and reduced the drawer heading sizes.
Passed 175 focused frontend tests, then all 45 Activity/App cases after the
final layout changes and extra timing regression. Typecheck, lint, Rust
formatting and five filtered core service tests passed. Isolated Windows
Activity, library maintenance, utility scans and Storage Explorer desktop
specs passed using generated fixtures. Checked drawer screenshots at both
window sizes. Restored the ordinary build (Vite chunk size warning) and passed
release preflight. Checked changed test scripts, local documentation links,
Prettier and Git whitespace. Foundation, page chrome, live library, macOS
formats and full current-head Windows and macOS CI remain pending before merge.

## 2026-12-23 — Repair PR #43 checks

Investigated [Foundation run 51371800848](https://github.com/gil00pita/Stillharbour/actions/runs/51371800848).
Updated the npm manifest, lock, development-only Cheerio adapter and dependency
policy tests for patched domutils and parse5. A direct domutils 4 override
broke selector queries, so the adapter also exports domhandler's `isTag`.
Updated the dependency and development notes. The maintenance fixture leaves
Photos before adding the comparison library, keeping the exact retained
preview count stable. Viewer controls wait for preparation and verify the
same generated photo across resize, rotation and reopening.

The Windows catalog crash test reported only a 45-second timeout. Reused the
bounded child runner in `test_process.rs` and `rename_fixture/restart_tests.rs`
to drain both pipes while running and report direction, phase and diagnostics.
Allow 90 seconds per child. All six boundaries in both directions still
require exit 81 and the same recovery, approval and catalog checks.

Passed clean install, dependency tree, low-threshold audit (zero findings)
and 18 policy tests with CI's Node 24.24.0 and npm 11.21.3. Passed rustfmt,
core test Clippy with CI features, five recovery/process tests, 13 other
child-runner cases and 16 gallery readiness tests under Vitest. Discarded
an overlapping local desktop run on the default port. A fresh Windows
instrumented build passed library maintenance, viewer controls and Activity
on a dedicated embedded driver port with generated data. Lint, the ordinary
build (existing chunk-size warning), release preflight, changed-file
formatting and Git whitespace passed. No production
permissions or preservation gates changed. Full Windows and macOS GitHub
checks remain required before merge.

## 2026-12-23 — Find and name people in photos

Added **People** under Utilities for the requested photo-only face gallery.
App, People, the shared tag suggestions hook and preview helpers support
opt-in local scans, paged review, deselection and reusing exact tags. The
worker uses three models from the pinned face-api package. It discards
descriptors after each scan. Updated npm pins, notices and the viewer test
canvas overload. The Rust library, generated bindings and Tauri command
validate all selected photo revisions before one additive tag transaction.
Added component, catalog and Windows desktop coverage with a generated
portrait fixture. Updated the guide, specification, acceptance, development
and dependency notes and recorded ADR 0104. No original-file gate changed.

On Windows, 25 catalog tests and 85 focused Vitest cases passed. Two earlier
FilterPanel runs failed at different assertions for review switches and tag
chip input. The final serial run passed without changing those tests.
The catalog test now checks the gallery query because the synthetic root
has no valid native path for detail reads. After installing the verified
helper pair, Clippy passed for core and shell, including the desktop-test
build. The native People spec passed twice, including the final gallery
changes. Two generated photos produced one two-photo tag album. The video
was skipped and all three sources verified unchanged.

Rustfmt, binding drift, lint, strict TypeScript, 17 release policy tests,
Prettier, local document paths, whitespace, the production build and
release preflight passed. Vite warned about large chunks. React Doctor
reported one warning for intentionally sequential face inference. Model
distribution review, recognition quality, large-library performance, native
macOS and current-head CI on both platforms remain open.

## 2026-12-23 — Verify People across different photos

For the completion and PR request, strengthened the People desktop fixture
with a second drawing. It shows the first face at a different angle and
scale alongside another face. Updated the fixture generator, desktop spec,
preview descriptions, component assertion, acceptance, development and
ADR 0104. The Windows WebView test matched the recurring face, loaded both
full-photo previews, toggled selection, saved two names, found albums with
two photos and one photo, and verified all three originals unchanged.
All 85 affected Vitest cases, lint, the instrumented build, Rust formatting
and whitespace checks passed. Synthetic drawings cannot establish accuracy
on personal photos. The required npm audit flagged the existing WebdriverIO
parser dependencies. Address those separately before cross-platform CI.

## 2026-12-23 — Restore the required npm audit for the People PR

Pinned parse5 8.1.1 and domutils 4.1.2 in the npm graph. The direct
domutils upgrade broke selector traversal. Added a private test-tooling
adapter under scripts/domutils-compat to supply the removed isTag export,
expanded dependency-policy tests and documented the pins. No audit rule
or workflow changed.

An isolated npm 11.16.0 clean install, dependency resolution and audit
passed with zero reported vulnerabilities. All 18 policy tests, focused
ESLint, Prettier, whitespace and the Windows People desktop scenario
passed. The ordinary production build and preflight passed after the
desktop test. Vite warned about chunk size. Both platform workflows
remain required on the PR.

## 2026-12-23 — Merge main into the Utilities redesign

Merged main through `622a910` at the owner's request. Resolved the sidebar
and specification conflicts by retaining the themed controls and adding
People to the shared Utilities list. Updated the acceptance checklist for
seven pages and preserved both implementation histories. Kept main's
scoped domutils adapter, package manifests, lockfile and dependency notes.
Removed the duplicate adapter and kept both sets of parser tests.

Before the merge, all 24 Windows desktop suites passed locally, including
the two fixture cases that timed out on GitHub. With the merged dependency
graph, a clean Node 24 and npm 11.16.0 install, npm audit, dependency
resolution, all 19 release and dependency tests and the generated bindings
check passed. All 819 frontend tests, lint, TypeScript and whitespace checks
passed. Prettier passed excluding the same ignored audit report. The merged
desktop scenarios and both platform gates remain pending.

## 2026-12-23 — Merge main into the Activity branch

Merged `622a910` (People) into PR #43. Resolved the npm manifest and lockfile
with main's existing domutils adapter, removed the duplicate adapter and kept
both sets of dependency tests. Combined the fixture instructions and log
entries. Updated the dependency notes to cover streamed HTML.

Clean install, dependency tree, low-threshold audit (zero findings), 19 policy
tests, 54 focused frontend tests and 35 Rust catalog and maintenance tests
passed. Rustfmt, binding drift, lint, Prettier, whitespace, the production
build and release preflight passed with the existing Vite chunk warning.
The isolated Windows build passed Activity, People, maintenance and viewer
controls. An additional local fixture verified that opening Activity preserved
an unsaved People tag through review and submission. Both platforms still
require CI on the merge commit.

## 2026-12-23 — Reconcile Activity with the Utilities redesign

Merged main at `1d3af26` into PR #43 and reconciled the specification and
acceptance tests. InspectionScreen, DuplicateStudio and SyncScreen retain
the new Utilities layout with one set of live controls. Activity uses the
shared theme, Windows display paths and the existing tabs recipe. Its
scrolling feed now contains the hidden filter label at minimum window size.
Updated the viewer, People and preview controls to match the generated
Chakra types.

All 824 frontend tests passed before the theme adjustments. The 143 affected
tests passed after those adjustments and 46 passed after fixing the drawer.
Type generation, type checking, lint, formatting, 20 policy tests, npm audit,
the production build and release preflight passed. Vite still warns about
chunk size.

Twelve selected Windows desktop suites passed across runs. The first run
caught the drawer overflow and a generated comparison fixture's cache
cleanup conflict. Activity, maintenance, page chrome and foundation passed
on a fresh run with the drawer fix. Cache safeguards are unchanged.
Whitespace checks passed. GitHub reported unavailable macOS runners on
the previous commit. Both platforms still require CI on this merge.

## 2026-12-23 — Start the restart-safe Backup & Sync plan

Saved the [implementation handoff](MOBILE_BACKUP_PLAN.md) and [ADR 0105](decisions/ADR-0105-mobile-backup.md).
App, BackupScreen, SyncScreen, SnapshotWorkflow and Structure guidance now use
one workspace. Overview reports catalog locations. Devices explains the closed
gate. Folder Sync loads comparisons on activation. Restore reuses existing
recovery checks. Updated component tests, native navigation cases, the guide,
spec, acceptance criteria, indexes and release status.

Added a test-only receipt experiment under `crates/core/src/backup`. Generated
bytes and progress share a disposable SQLite transaction. No live schema,
network receiver, phone access or production execution change. The next step
is B2b protocol and security review before pairing.

On Windows, 106 focused Vitest cases, typecheck, lint, three receipt tests,
Rust formatting and core Clippy (library and tests with warnings denied)
passed. Chrome with simulated locations covered manual tab activation and
layout at 660×560 light and 1180×780 dark. After fetching and verifying the
missing pinned helpers, the instrumented desktop build passed with debug
symbols and incremental compilation disabled. Four native cases covered
page layout, utility navigation and an M4 snapshot with generated files,
including restore comparison. The layout review exposed an extended Windows
path prefix in Overview. Applied the Settings display formatter and added a
regression assertion. All 106 focused frontend and four Windows cases passed
again after the fix. Rebuilt the ordinary frontend and passed release preflight.
Vite warned about large chunks. Changed desktop script syntax, Prettier,
local documentation links and `git diff --check` passed.
These tests give no phone or real-library recovery evidence.
Native macOS, mobile devices, the full suites and both-platform CI remain pending.

## 2026-12-23 — Protect read-only libraries and add Import to Photos

Requested read-only enforcement across utilities and an easy import path for
folders, URLs, servers and devices. [Import research](IMPORT_SOURCES.md)
compares documented workflows. [ADR 0106](decisions/ADR-0106-read-only-import.md)
records the access decisions. Updated the spec, guide, acceptance criteria,
release status, indexes and mobile handoff.

The core library service and destination checks now coordinate root changes,
exports and write scopes using native directory identities. Catalog mode
changes retire invalid import preferences. Copy, sync, snapshots, restore and
key export check protected destinations. The service refuses overlapping
app data, including legacy registrations. Updated the Rust IPC contract,
generated bindings and Tauri browser handoff. Added PhotoImport to initial
setup and LibraryHeader, a locked read-only review in RootSetup and settings
guards against stale choices. Added unit and Windows desktop regression cases.

Manual Import indexes a reviewed folder in place. Web downloads use the
external browser after confirmation. Mounted folders must pass existing
native checks. No provider access, direct device transfer, network support
expansion or production execution gates changed.

On Windows, the initial core library run passed 551 tests with 14 ignored.
A simultaneous rebuild hit a Windows linker lock on the running test binary.
Retried in a separate debug profile. A new regression test initially used a
noncanonical temporary path. Correcting the test to use the native canonical
parent kept the production identity check intact. After the additional
write-scope and legacy startup checks, 87 focused core tests passed with 12
ignored. The Windows library and backup comparison integration targets passed
10 tests with one ignored. The library flow target ran zero tests on Windows.

The full frontend check passed formatting, lint, typecheck, 820 Vitest cases
and 17 release-policy tests. The instrumented Windows build and four native
cases passed across utilities-scans, page-chrome and m4-application. They
included a generated picker selection, read-only registration and source
audit, desktop layouts at two widths and a generated snapshot/restore.
Rebuilt the ordinary frontend and passed release preflight. Vite warned about
large chunks.

Rust formatting and Clippy for the default core and feature-enabled workspace,
the generated binding check, two native URL validation/cancellation unit tests,
local Markdown links and `git diff --check` passed. No real library or live URL,
phone, network share or provider was used. The browser success path used a
mock. macOS, physical devices, complete native suites and both-platform CI
remain pending. Keep the preservation gates closed. The next mobile step
remains B2b protocol and security review.

## 2026-12-23 — Merge the latest main into PR 45

Merged the People changes from 622a910. Resolved App navigation and kept both
sets of documentation and implementation history. People retains ADR 0104.
Renumbered the proposed mobile workflow and read-only import decisions to
0105 and 0106 and updated the handoff and indexes.

The initial direct parser upgrade cleared the audit but broke WebdriverIO
selector traversal. Kept main's tested domutils compatibility adapter and
parser pins unchanged. A clean npm install, low-threshold audit with zero
reported vulnerabilities, all ten dependency-policy tests and staged
whitespace checks passed. Git reports no unresolved files. The snapshot
recovery failure on Windows and macOS needs a separate fix.

## 2026-12-23 — Restore a missing read-only source safely on PR 45

The Windows and macOS preservation jobs both failed when a generated source
was moved offline before historical restore. The new guard required opening
that missing source even for an approved restore to a separate directory.

Updated library destination and snapshot admission. The same-volume recovery
case requires the exact source binding from the reviewed manifest, a verified
parent on the original volume, a native lookup proving absence and separate
write chains. A moved original remains protected by identity. Other utility
writes keep their existing checks. Added a regression test and updated the
spec, acceptance criteria and ADR 0106.

On Windows, all six focused protection tests and both ignored native
application recovery tests passed when run explicitly with the pinned
helpers, including the failing historical restore. The merged frontend passed
formatting, lint, typecheck, 827 Vitest cases and 18 policy tests. Binding
drift and whitespace checks passed. No workflow or preservation gate changed.
The earlier macOS cancellations reported hosted runner capacity limits.
Fresh cross-platform CI remains required.

## 2026-12-23 — Check both directions of app-data overlap on PR 45

The macOS workspace job at 4e23214 passed its core unit tests but the
library flow test still expected a parent of the application data directory
to register. Moved that case into a shared fixture for library_flow and
windows_library. Check the native paths and available case aliases, require
rejection before a root or job exists and verify that a separate sibling
scans only its photo. Compare the original and cache bytes afterwards.
Updated the acceptance criteria. Production code and CI gates are unchanged.

The feature-enabled Windows library target passed 12 tests, including the
new shared case, with two manual timing probes ignored. Rustfmt, focused
Clippy, Prettier and whitespace checks passed. At 4e23214 the Windows
foundation and both transport jobs passed on GitHub. The local Windows
People, utilities and page chrome suites, production build and preflight
also passed at that revision. The revised macOS test needs a hosted runner.

## 2026-12-23 — Close remaining read-only gaps from PR 45 review

Fixed the repository inspection and stale preference findings. Reconciliation,
retained recovery, exact-version verification and catalog restore now share a
write lease that rechecks the open catalog before helpers run. Standalone
configuration reads also take a lease because restic can write a lock. A
matching historical source may still be confirmed missing during recovery.
The mode change transaction clears the affected destination hint in either
direction, including preferences hidden by older catalogs. Added regression
cases in snapshot and metadata export tests. Updated the spec, ADR 0106 and
acceptance criteria.

On Windows, 15 focused tests passed, followed by both native snapshot
application recovery cases run explicitly. Rust formatting, default and
feature-enabled Clippy, Prettier and whitespace checks passed. Catalog and
process-exit recovery checks and both-platform CI remain separate gates.

## 2026-12-23 — Fix the Photos toolbar check on PR 45

After GitHub canceled macOS jobs for lack of runners, a retry exposed an
outdated three-button expectation in the native Foundation suite. Shared the
exact toolbar order check in `tests/desktop/photo-toolbar.mjs` between
`foundation.e2e.mjs` and `utilities-scans.e2e.mjs`. Both now require Import
before Display options, Filter and Select. Updated the acceptance criteria.
Application behavior and workflow requirements are unchanged.

A fresh Windows desktop test build and the generated utility scan passed,
as did 29 focused frontend tests, syntax checks, ESLint, Prettier and
`git diff --check`. The macOS side-panel test and full CI on both platforms
remain to be verified on the updated commit.

## 2026-12-23 — Merge the Utilities redesign into PR 45

Merged main through `1d3af26` at the owner's request. Resolved seven conflicts
in App, SyncScreen, SnapshotWorkflow, the utility scan scenario, acceptance
criteria, the guide and this log. The shared Utilities list keeps People and
one Backup & Sync entry. Folder Sync retains section navigation and history.
Backups keeps the new profile focus behavior. Restore omits profile creation,
backup review and scheduling. The native test covers these tabs alongside the
read-only Photos import. Updated the specification and kept both log histories.

On Windows, all 830 frontend tests and 19 release and dependency checks
passed. TypeScript, lint, Prettier, whitespace checks, desktop and production
builds and release preflight passed. Vite warned about large chunks. Seven
generated desktop suites passed covering utility scans, page chrome, appearance,
control consistency, M4 application, viewer controls and the map. Both target
platform CI runs are required on the merge commit.

## 2026-12-23 — Wait for the filtered page request in PR 45 CI

The Windows quality job on `1a638a0` observed the filter callback before
the asset feed effect had issued its request. The rapid typing test in
`FilterPanel.test.tsx` now excludes the initial page load and waits for
exactly one page query for `jpg`. It still requires one change and an open
panel. Updated the acceptance criteria. Application timing is unchanged.

All 42 FilterPanel, asset feed and library controller tests passed on
Windows. The affected case passed three additional runs. TypeScript,
focused ESLint, Prettier and whitespace checks passed. The previous full
frontend run predates this test change. Both platform CI runs remain required.

## 2026-12-24 — Keep inline progress in Backup & Sync

Merged main at `d4d12a1` into PR #43 after the Photos import and read-only
library changes landed. Resolved SyncScreen and this log. Folder Sync keeps
the combined workspace, filtered history and one live cancel action.
Added a regression for Results focusing a reopened comparison. Updated the
activity plan, guide, specification and acceptance tests. PhotoImport now
uses the theme's centered dialog and SnapshotWorkflow uses its heading
font token. No changes to native safeguards or CI requirements.

All 180 selected frontend tests, 13 Rust metadata export tests and the
Windows library overlap case passed. Lint, formatting, production build
and release preflight passed with the existing Vite chunk warning.
Binding drift, all 20 policy tests, npm audit and whitespace checks passed.
The Windows utility, Activity, maintenance and backup scenarios passed.
Foundation passed on an isolated rerun after a generated cache cleanup
conflict. Page chrome timed out waiting for native pointer hover even
after reactivating the test window. The hover assertion remains in place.
Both platforms require fresh CI on the new merge.

## 2026-12-24 — Stabilize the Activity scroll check on PR #43

The Windows desktop run on `90c7d13` passed 24 suites, including page
chrome and foundation. Activity timed out restoring the scroll offset.
The screenshot showed that the first selected photo had moved to second
place during initial discovery. In `tests/desktop/jobs-page.e2e.mjs`, wait
for the generated scan, previews and complete feed with the shared Photos
readiness check before measuring. Use matching window bounds and require
one selection and a positive offset. Keep the exact post-retry checks for
the selected ID and offset. Updated the acceptance criteria.

All 45 focused tests passed. The Windows Activity fixture passed four
consecutive runs, including the final window-size change. Syntax, ESLint,
Prettier and whitespace checks passed. No application or CI configuration
changed. Both platforms require CI on this commit.

## 2026-12-24 — Utilities navigation and horizontal controls

Split App and BackupScreen navigation into Backup with Restore, Folder Sync
and Devices. Retained the passive Backup overview and pairing limits.
Removed Structure Formatter's wide vertical layout. SyncScreen, SyncWorkflow
and KeeperControls show short fixed choices inline. Custom holds its selection
at preset rates. Updated component and desktop tests, guide, spec, acceptance
criteria, mobile plan and release status. No backend changes.

TypeScript, focused ESLint, Prettier and whitespace checks passed. All 112
focused tests passed after correcting the comparison interaction test. The
26 formatter and preset tests passed again after the narrow label adjustment.
Native layout checks and full Windows and macOS CI remain pending before merge.

## 2026-12-24 — B2b staging and Immich protocol experiment

The owner requested B1–B6 with Stillharbour serving published Immich and
Pixels clients. No physical test devices are available. B1 and B2a were
already implemented. Updated the mobile plan, ADRs 0105 and 0107, decision
indexes, specification, acceptance criteria and release status. The
review reference is Immich v4.0.1. No approval for a custom mobile client
or QR flow was assumed.

Added a test-only native receiver and HTTP router under
`crates/core/src/backup/mobile_receipt`, registered through
`mobile_receipt.rs`. Pinned development dependencies in the core manifest
and Cargo.lock. Generated requests use a known source, mock bearer and
temporary directory. Test publication precedes a durable receipt. Interrupted
tails stay available for review. No real catalog, port, firewall, account,
library or production capability changed.

Windows passed all 16 focused mobile receipt and paced I/O tests, including
three existing receipt tests, five native cases, two HTTP cases and six
limiter cases. Locked core library and test Clippy with warnings denied,
Rust formatting and whitespace checks passed. Disk full is simulated.
No frontend changes or fresh B1 native run. B2b remains open for owner
review of credentials and exposure, macOS evidence, real client session
requirements and failure testing. B3–B6 still require hardware, library
integration, bounded background authority and qualified recovery.

## 2026-12-24 — Continue B2b with generated Immich sessions

Extended the in-process Immich router and its auth module with discovery,
login, validation, logout, token rotation, expiry, login cooldown and
bounded upload admission. Recheck the grant after multipart parsing under
the same lock as publication. Updated ADR 0107, the plan, specification
and acceptance tests. The fixture uses generated credentials only.

All 20 focused Windows receipt and paced I/O tests passed, including
logout between authorization and upload handling. Locked core Clippy
passed with warnings denied. No listener, real login, macOS or phone tests.
B2b remains open for the account and network review, client sync semantics
and native qualification.

## 2026-12-24 — Approved private HTTPS development receiver

Implemented the owner's B2b development approval in the Rust test receiver,
auth and LAN modules, core manifest and lockfile. Added one-interface and
one-peer admission, validated custom DNS names, TLS trust and hostname checks,
OS-scoped secrets, bounded connections and shutdown. Updated ADR 0107,
decisions, dependencies, development instructions, mobile plan and release
status. No firewall, trust store or provider changes. Switched to the supported
AWS-LC provider after Clippy flagged the deprecated TLS builder.

Windows loopback HTTPS and generated Credential Manager tests passed. No
trusted LAN chain, selected interface, second peer or physical phone was
provided. The real LAN probe was skipped. macOS, abrupt termination cleanup,
client interoperability and B2b qualification remain open.

## 2026-12-24 — Library, mobile and backup setup and activity badges

Added FirstRunWizard and MobileSetup, local catalog-scoped setup preferences,
RootSetup and App integration, Devices address controls and Structure Formatter
defaults. The backup choice opens profile review after successful scan admission.
Used provider browser handoffs and a confirmed native DNS check instead of
collecting provider tokens. Updated the Rust contract, Tauri handler, IPC,
bindings, library and sync job status, foundation polling, tests, spec,
acceptance criteria, guide and status. The sidebar reads observed job state.
No production phone listener, DNS writes, file reorganization or backup
execution was enabled.

All 115 selected frontend tests passed. TypeScript, focused ESLint, Vite
production build, locked desktop check, binding drift, core Clippy, Rust
formatting and whitespace checks passed. The build retains the Vite chunk
warning. The desktop check passed after fetching and verifying the pinned
helpers. The combined Windows run passed 31 Rust tests and skipped two
opt-in cases. The isolated credential test passed separately. Generated
Chrome checks at 1180×780 and 660×560 found no horizontal overflow after
spacing adjustments. Chrome emitted an Emotion first-child SSR warning.
No native desktop wizard automation, provider updates, live phone transfer
or restore qualification. Both platforms still require full CI.

## 2026-12-24 — Reduce the first-run Backup title

Changed the Backup question in FirstRunWizard.tsx from xl to md and kept
keyboard focus visible. All 23 App tests passed. Checked generated Chrome
previews at 660×560 and 1180×780. The title fits on one line in both.
Prettier and whitespace checks passed. Native CI remains pending.

## 2026-12-24 — Remove the Backup heading outline

FirstRunWizard now moves focus to the checked backup option on entry.
App.test.tsx verifies keyboard focus. All 23 App tests passed. The generated
Chrome preview confirmed the plain heading and visible option focus.
Whitespace checks passed. Native CI remains pending.

## 2026-12-25 — Repair PR 46 workflow failures

The test receiver in `backup/mobile_receipt/receiver.rs` compares directory
volume and file IDs across journal and stage creation. Directory link counts
can change as entries appear. File identity and single-link checks remain intact.
The foundation desktop tests select the direct scan action explicitly.
Control consistency checks all three wizard buttons. Timeline navigation
checks the visible final asset against an independent lookup of index 959.

Windows receiver tests passed (16 passed, two opt-in tests ignored). Rust
formatting, focused ESLint, Prettier and whitespace checks passed. Native
desktop and macOS verification remain pending. Production gates are unchanged.

## 2026-12-26 — Fix catalog restart tests after the Backup rename

Updated `tests/catalog-desktop/native.mjs` to open Backup and verify that the
same navigation control disappears during catalog switching. On Windows,
`npm run desktop:test:catalog` passed both session ownership tests and all
three generated catalog launches. Focused ESLint, Prettier and whitespace
checks passed. GitHub reported no hosted runner for three macOS jobs.
Both platforms still require passing CI before merge.

## 2026-12-26 — Create an empty library and choose its structure

Added the native library home in core catalog activation, executor directory
creation, scan exclusions, the IPC contract and generated bindings. Updated
Tauri startup, App, FirstRunWizard, RootSetup, SettingsScreen and
StructureFormatter. See [ADR 0108](decisions/ADR-0108-library-home.md).
Confirm an empty local folder and explicit layout, create Photos and the
hidden database directory, then reopen. Keep legacy catalogs in place.
Settings blocks navigation while editing, validating or previewing. Saved
rules are device-local. Reorganization remains a simulation. Updated the
specification, acceptance criteria, guides and desktop scenarios.
Generated Windows tests verified hidden storage, refusal and reopen cases.

## 2026-12-26 — Simplify library permissions

Removed the setup and default permission choices from RootSetup and
FolderDefaults. Native creation always registers Photos as Managed.
The regular folder import command requires a referenced root. Existing
permissions and the stored preferences format remain intact. Updated
Settings, App and desktop fixture expectations. The generated creation
test checked the saved mode and UI tests checked both entry points.

## 2026-12-26 — Append existing Stillharbour libraries in place

Added a native picker, bounded library record and header inspection, and
registration without a scan in library_home, library service and Tauri.
Updated IPC, useFoundation, welcome and Library locations. A transferred
Photos folder joins the current list after review, including on first run.
The previous database stays separate. Albums, tags and external folders
do not migrate. A generated Windows fixture checked a changed location,
replacement, duplicate rejection, preservation of existing entries and
unchanged source bytes. Updated the same guides and acceptance criteria.

### Local validation for these library changes

Windows passed 10 core activation tests, 18 filter and library maintenance
tests and six Tauri startup tests. The focused Vitest runs passed 115 tests
across 11 files. Used a separate build directory and an identical frontend
source copy with locked dependencies because of local disk and memory
pressure. Retried resource failures, installed the verified pinned backup
helpers and fixed a strict optional-prop type error. All 51 App and Settings
tests passed again after the fix. The production frontend build passed with
Vite's large-chunk warning. Focused ESLint, Prettier, Rust formatting,
Clippy with warnings denied, `npm run bindings:check`, local documentation
paths and whitespace checks passed. No personal library was used.

Native WebView scenarios, macOS, packaged builds and full CI remain pending.
Both platform CI runs and existing preservation gates still apply.

## 2026-12-26 — Fix the Windows desktop check for import switches

PR #48 failed in `tests/desktop/control-consistency.e2e.mjs` because the
test expected a light thumb on every switch. Import now locks Read only
on, and checked switches use the ink colour in dark mode. Updated the
test and acceptance criteria to check both states and verify the lock.
Application styles and permissions are unchanged.

Reproduced the GitHub assertion in a generated Windows WebView2 fixture.
The revised spec passed against the same binary at both widths and in
both themes, with 31 source files verified. Focused ESLint, syntax,
Prettier and whitespace checks passed. Restored the production frontend
with `npm run build` and passed `npm run release:check`. The build retained
its large-chunk warning. Full CI and macOS verification remain pending.

## 2026-12-26 — Reconcile PR #48 with the squash merge on main

GitHub retargeted the library branch to main after PR #46 merged. Verified
that the squash commit `0d3034d` and the previous base `a2405cf` have
identical Git trees. Merged main and verified that the resulting tree
matched `b51ead8` before this log entry. No source, test or workflow
changes were necessary. Git whitespace checks passed.

The previous head passed Windows Foundation and transport checks and
the macOS workspace suite. GitHub cancelled the remaining macOS jobs
because hosted runners were unavailable. Fresh checks on the merged
branch are required before merging the PR.

## 2026-12-26 — Review and correct people while scanning

People now shares the Photos banner and progress track, streams matches into
the paged gallery and keeps review available during scanning. The scan and
review components separate pending faces from saved names. Users can merge
groups, replace a name or remove it from selected photos. New arrivals stay
unchecked during review. The Rust library model, service, store, Tauri handler
and generated bindings support atomic edits of the exact prior photo tag.
Only confirmed names persist. Updated the guide, specification, acceptance
criteria, ADR 0104 and frontend, catalog and desktop tests.

On Windows, 133 focused frontend tests and 25 catalog tests passed. The
generated People desktop test passed with the real matcher, per-photo
correction, removal, merge, tag albums and original-file verification.
Concurrent builds hit Windows memory limits. The final catalog rerun passed
with one Cargo job and 32 core test codegen units. The isolated desktop
build, production build and release preflight passed. TypeScript, focused
ESLint, Prettier, Rust formatting, core and desktop Clippy, IPC binding drift
and whitespace checks passed. Both platforms still require CI before merge.
No release or original-file execution gate changed.

## 2026-12-26 — Redesign People for scan setup and review

Replaced the oversized folder picker and single-column face rows with a
compact selector, original portrait illustration and responsive gallery.
People, Gallery, PeopleSelect and Review now show named and unnamed filters,
bounded portraits and a naming panel that moves above the photos in narrow
workspaces. Existing scan, merge and catalog operations are unchanged.
Updated the guide, specification, acceptance criteria and People tests.

On Windows, 56 focused frontend tests passed. The 15 People tests passed
again after adjusting filename truncation. An isolated browser fixture
checked setup, groups, review and merge at seven widths from 420 to 1480
pixels in both appearances. No horizontal overflow was detected.
The first isolated executable disappeared before launch. After rebuilding
in the worktree, the Windows People desktop test passed, including picker
and portrait dimensions, tag edits and original-file verification. A second
run captured the generated fixture screens. TypeScript, focused ESLint
and Prettier, production build, release preflight and whitespace checks
passed. macOS and full CI remain pending before merge.

## 2026-12-26 — Merge latest main into the People branch

Merged `origin/main` at `0d3034d`. Its tree matched the Utilities commit
`a2405cf` that the People work builds on. Kept the People additions in
`docs/CODEX_SPEC.md` and this log when resolving both conflicts.
Before adding this entry, the index and working tree matched `c2c3ad3`
and both whitespace checks passed. Application files were unchanged,
so no application tests were rerun. Full CI remains required before merge.

## 2026-12-26 — Fix the macOS People desktop check on PR #47

After three attempts without a hosted macOS runner, the desktop suite
reported a non-square review crop. Reproduced a 136 × 140 image inside
a 140 × 140 frame in WebKit. In `Review.tsx`, derive the portrait height
from its width with a square aspect ratio. The People desktop test now
reports measured dimensions and repeats the check after switching back
from photos with one item deselected. Updated the acceptance criteria.

WebKit and Chromium browser fixtures passed at seven widths from 420 to
1480 pixels, including the view switch. The isolated Windows native People
test, 15 People component tests, typecheck, focused ESLint, Prettier and
whitespace checks passed. Native macOS and full CI remain required.

## 2026-12-26 — Stabilize the Windows filter check on PR #47

The Windows quality job showed the Favorites click restoring the previous
review flag in the FilterPanel test. A checked input can precede the
controlled query update. The test now waits for each active filter button,
checks that the panel stays open and verifies the last submitted query.
Updated the acceptance checks. No application or workflow code changed.

All 29 FilterPanel cases passed. The affected case passed three additional
focused runs. Typecheck, focused ESLint, Prettier and whitespace checks
passed. Both platforms still require full CI.

## 2026-12-26 — Merge the library setup and import changes from main

Merged `origin/main` at `2f8b83e` into the People branch. Resolved the
capabilities table in `docs/CODEX_SPEC.md` with the updated Structure
description and live People review. Retained both implementation histories.
The code and test changes relative to main have the same Git patch ID as
before the merge.

Typecheck, binding verification, 122 UI tests, the Rust person-tag
transaction test, documentation formatting and whitespace checks passed.
The merged commit requires fresh Windows and macOS CI.

## 2026-12-27 — Keep People scanning across page changes

Moved the People scan owner into the catalog scope in App. The view can
hide while one worker continues. Returning restores progress, results,
the selected group, draft name and checked photos. Closing the catalog
stops the worker. People now shares the current thumbnail generation
through IPC and retries a request superseded by gallery navigation within
the existing limit. Updated the specification, user guide, acceptance
criteria and ADR 0104.

All 78 focused frontend tests passed, including navigation during startup,
completion while away, preview queue changes and catalog teardown. The
Windows desktop People fixture passed after navigating to Photos during
the scan and back, editing tags and verifying the three generated files.
Typecheck, focused ESLint, production build and release preflight passed.
The existing bundle size warning remains. PR #47 passed all 12 checks
and merged before this follow-up. Fresh CI is required for these changes.

## 2026-12-27 — Review all Stillharbour screens and fix UI errors

Reviewed the 13 navigation destinations with generated browser fixtures
at 660 × 560 in light mode and 1180 × 780 in dark mode, plus first run,
the viewer, filters, album editing and Structure Formatter. Checked long
labels, failed previews, extreme aspect ratios and collapsed navigation.
No real library was used.

Updated the Chakra theme and shared controls, sidebar, setup, inspection
and settings screens. Restored activity dots, focus indicators, dividers
and overlay backdrops. Fixed Map to Photos search and actions, stale DNS
feedback in Devices and unintended album submissions from photo controls.
AssetTile, AssetBrowser, TextList and the gallery layout now keep selection,
failure text and retry actions separate. Extreme shapes fit inside padded
tiles. Updated tests, design references, specification, acceptance criteria
and user guide. Native file operations and preservation gates are unchanged.

Chakra type generation, formatting, lint, typecheck, 864 frontend tests,
20 release policy tests and whitespace checks passed. Built the Windows
media worker and desktop test app. Albums, appearance, control consistency,
viewer controls and Map passed on generated native fixtures. Map to Photos
failed once during resize. After waiting for the requested viewport and
checking the same geometry and click targets, it passed twice. Restored
the production frontend with `npm run build` and passed `npm run release:check`.
The existing bundle size warning remains. Full Windows and macOS CI is
required before merge. Packaged release and preservation gates remain closed.

## 2026-12-27 — Fix PR 50 gallery checks on macOS

After GitHub retried jobs that could not acquire a hosted Mac, the desktop
fixture showed the correct leap-day result in selection mode. The test was
waiting for an Open action, then its remaining query left the timeline test
with only one photo. In `tests/desktop/foundation.e2e.mjs`, check the cleared
thumbnail, finish selection before date search and restore a scrollable
gallery before testing the wheel. Documented these steps in `DEVELOPMENT.md`.
Application behaviour and CI requirements are unchanged.

Syntax, ESLint, Prettier, whitespace checks and 49 focused frontend tests
passed. An isolated Windows run of the affected steps passed both date
formats and the wheel check starting from a single result. All 31 generated
files verified unchanged. Restored the production build and passed release
preflight. The existing bundle warning remains. The full macOS fixture and
both platforms' CI must pass on the new commit before merge.

## 2026-12-28 — Build test installers on version tags

Added `.github/workflows/installers.yml` for numeric `vMAJOR.MINOR.PATCH`
tags. Windows x64 builds unsigned NSIS setup and Apple Silicon builds a DMG
with ad-hoc app signing. Each job uploads only its installer after release
preflight and worker smoke. No public release is created. The shell in
`src-tauri/src/main.rs` reads Tauri's package version so the app matches
the installer. Added `scripts/tests/installers-workflow.test.mjs` to the
package.json release suite and updated development, dependency, capability,
acceptance and release guidance.

On Windows, a local Tauri build with version override 0.1.1 produced
`Stillharbour_0.1.1_x64-setup.exe`. Both executable version resources
matched. Release preflight, worker/SQLite smoke, 22 policy tests, 29 App
tests, 12 shell tests, Clippy, rustfmt, actionlint, ESLint, Prettier and
whitespace checks passed. The existing frontend chunk warning remains.
Checked both Bash argument sets locally. No tag was pushed. The hosted
upload, Mac build and installation tests still need verification.
Both-platform CI, trusted signing and clean-machine acceptance remain open.

## 2026-12-28 — Recover interrupted People scans and confirm names

Updated People, the shared FilterFields cards, the worker, the Rust library
schema and generated bindings, and the native shell's new `people_scan.rs`.
Library selection uses radio cards. Person numbers stay stable across
filters. Back to people sits below the header. Full photos outline the
reviewed face. Tag, merge, replace and remove actions require confirmation
of the exact selection. Names remain photo-level catalog tags.

The native process holds a bounded recovery point during scanning. A new
WebView can resume after validating the page prefix, photo revisions and
rotation versions. The worker rebuilds crops and anchors. No descriptors,
images, names or approvals enter the checkpoint. Updated People and App tests,
the desktop fixture, ADR 0104, specification, guide, development and acceptance
pages. The reported spontaneous restart was not reproduced. A browser probe
with 32 generated pair scans showed stable live tensor counts. A separate
worker replacement probe matched the original face and separated the second.

After correcting test mocks and waiting for card and recovery state, 57
frontend tests, 13 shell tests, the atomic person-tag catalog test, Clippy,
rustfmt, bindings check, ESLint, Prettier and whitespace checks passed.
Stopped the shared-target test build when a development app was active.
Built the worker and desktop app separately in `target/people-check/target`.
The isolated Windows People test passed a forced WebView reload, explicit
resume, two names on one photo, corrections and unchanged source checks.
WDIO logged an executeAsync shim error and JSON diagnostics during the
passing run. Restored production output and passed release preflight with
the existing chunk warning. A full native process restart loses temporary
results. macOS and full both-platform CI remain pending.

## 2026-12-28 — Keep confirmed names with their face positions

Requested a durable link between each name and face in a shared photo.
Added schema 19 and the catalog actor's reviewed face writes in
`library/store/people.rs`, with migration fixtures, typed library requests,
detail responses and regenerated bindings. Confirm saves the tag and
revision-bound box together. Rotations transform the box. Changing the
source revision or dropping its tag retires it. Existing tags gain no
guessed positions. Updated People, the shared checked preview helper, Photo
details, acceptance tests, the guide, specification, development and release
notes, decision index and ADRs 0104 and 0109. Full catalog copies include
positions. Portable metadata exports omit them.

After fixing a test fixture borrow, 85 focused catalog, migration, recovery
and metadata tests passed. The two ignored native cases ran in the separate
25-test feature-enabled catalog restore suite, which passed. All 13 shell
and 60 focused frontend tests passed. The isolated Windows People fixture
rescanned the generated pair and verified Sam's left box and Lee's right
box in Photo details, plus unchanged source bytes. WDIO still logged
null-to-u32 diagnostics. TypeScript, bindings, Clippy, rustfmt, ESLint,
Prettier, whitespace checks, the normal build and release preflight passed
with the existing chunk warning. Older builds reject upgraded catalogs.
macOS, full CI and packaged acceptance remain pending.

## 2026-12-28 — Desktop sharing and first-use warning

Added Share link to the viewer and selection toolbar, Share album for custom
and tag albums, and link management in Devices. ShareDialog remembers the
warning opt-out after Continue for this catalog and computer, with a reset
in Devices. Updated Rust selection and cache access, IPC bindings, Tauri
sharing and viewer adapters, gallery assets, dependencies, lint configuration,
tests, guides, specification, acceptance criteria and ADR 0110. Only reviewed,
re-encoded previews are available. Grants end on expiry, revocation or exit.
The saved hostname must match a separately configured HTTPS proxy origin.

Verified pinned helpers after the initial missing-resource failure. Fixed
checkbox association and menu dismissal, then passed 95 focused frontend
tests, two gallery tests, four focused Rust cases, 20 release tests, bindings
drift, lint, typecheck, changed-scope React Doctor, formatting, Clippy,
documentation link and whitespace checks. The first native selection had an
uncached photo and correctly refused sharing. Used the two known tagged JPEGs
for the success case. Windows Albums passed with the loopback option, including
the warning preference, one-photo review, protected selection, JPEG delivery
and revocation. All 31 generated sources verified unchanged. The WDIO service
logged a patchBrowserExecute hook error despite the passing assertions and
receipt. Restored the production build and passed release preflight. The
bundle size warning remains. No external proxy or recipient device was tested.
Private HTTPS integration, macOS, both platforms’ CI and existing release
and preservation gates remain open.

## 2026-12-28 — Integrate roasted-mole into desktop sharing

Fast-forwarded add-photo-album-sharing to `666a516` and restored the pending
sharing work. Combined People and sharing in the Rust library model, store
and Tauri dispatcher. Regenerated TypeScript bindings. Kept the face position
decision at 0109, moved desktop sharing to 0110 and updated the decision
index and references. Both implementation histories are retained.

Passed 103 focused frontend tests, six Rust cases, 22 release tests, binding
drift, Clippy, rustfmt, whitespace checks, the frontend build and release preflight.
The existing bundle size warning remains. No new native desktop or macOS
run for this integration. Both platforms’ CI is still required before merge.

## 2026-12-28 — Let large catalogs finish the startup snapshot

Reproduced the reported startup timeout on a generated schema 18 catalog
larger than 25,600 pages. In `crates/core/src/catalog.rs`, each new low in
remaining pages now resets the 200-step retry limit. Busy steps and repeated
copies of the same pages still count toward it. Kept the pre-upgrade copy,
validation and no-replace publication. Updated the guide and acceptance tests.

After correcting a fixture parameter type, 102 focused Windows tests passed
with 12 opt-in cases skipped. The large catalog upgraded to schema 19 and
both versions reopened with matching identity and records. A locked source
returned busy without publishing a copy. Migration interruption tests,
rustfmt and core Clippy passed. No user catalog or media was opened.

## 2026-12-28 — Allow Windows to publish the startup backup

Reproduced the follow-up publication error (Windows sharing violation 32)
with the activation store and selection held through a schema 18 upgrade.
The first regression had opened the catalog without the selection guard.
In `catalog_restore/activation.rs` the guard now uses the existing app-owned
directory opener. Only the catalog directory allows write sharing. It still
denies rename and deletion. Ancestors, scanned roots, catalog identity checks
and no-replace publication are unchanged. Added the activation regression in
`activation/tests.rs` and updated the specification and acceptance tests.

Passed 107 focused Windows tests (12 opt-in skips), all 26 feature-enabled
catalog restore tests, rustfmt, core Clippy, Prettier and whitespace checks.
The two generated snapshot process interruption tests passed before the
selection change. Rebuilt the Windows debug app without test automation and
passed its SQLite and media worker smoke checks. The existing frontend chunk
warning remains. Used disposable catalogs only. Real-library startup, macOS,
full CI and packaged acceptance remain unverified.

## 2026-12-28 — Queue face scans and avoid the first-use reload

The first People worker triggered late dependency optimization in Vite.
With an isolated cache and browser profile, the first worker launch caused
one full reload. Including face-api at startup in `vite.config.ts` let the
same worker reach ready with zero reloads. The unsaved-work warning remains
available for deliberate reloads during a scan.

The Rust library and Tauri People handler now reserve the file scanner
before starting the matcher. Updated the request schema, generated bindings,
People UI, tests, guide, development notes, specification, acceptance checks
and ADR 0104. Waiting can be cancelled without clearing an earlier batch
or recovery point. A WebView reload releases the old worker's slot.
The queue stays in memory. A new file scan must wait until People finishes
or is cancelled.

Passed four core scheduling tests, two native shell tests and the focused
People and App suites. TypeScript, ESLint, bindings, Clippy, rustfmt and
Prettier passed. Generated fixtures only. Both platforms' CI remains required.

## 2026-12-28 — Repair PR 52's Windows Albums check and reconcile main

The Windows desktop job timed out after Continue. Its screenshot showed
the album with no sharing dialog. The aggregate Windows check failed on
that job. ShareDialog now keeps the same dialog mounted from warning to
review and ignores outside clicks. Cancel and Escape still dismiss it.
Added a dialog identity regression and updated acceptance criteria. The
Albums desktop test verifies the checkbox and the same dialog before
checking the generated previews. A local run also hit the initial folder
button before it was enabled, so the fixture now waits for readiness.

Verified that main's squash `80f5b5e` and the integrated `666a516` have
identical trees. Merge `d725a6a` recorded main as a parent with no file
changes. No CI job, assertion about publication or release gate was skipped.

All 105 focused frontend tests passed. Isolated Windows People passed a
mid-scan WebView reload and resume. Albums passed with and without loopback
sharing, including the warning preference, both previews and unchanged
bytes for all 31 generated sources. The loopback run also verified the
passcode, JPEG and revocation. WDIO still logged its execute shim and
null-to-u32 diagnostics. macOS and full CI remain pending.

## 2026-12-28 — Play compatible AVI clips after webview decode failure

The user reported a reachable AVI that the desktop decoder rejected. Extended
the Rust RIFF reader, library playback, generated IPC, Tauri playback adapter
and VideoPlayer. Play bounded Motion JPEG batches in the viewer, with pause,
seek and a video-only notice for audio tracks. Offer an explicit Windows VLC
handoff for AVI using a revalidated read-only handle. Keep FFmpeg out of
the default app. Updated ADR 0100, format and dependency notes, user and
development guides, spec, acceptance criteria and media tests.

Passed 23 Rust media and playback tests, two Windows catalog cases, one
Tauri playback test, bindings check, rustfmt, Clippy, TypeScript, changed
file lint and formatting. Windows desktop media verification advanced
between distinct AVI frames, sought back, played MP4 and verified three
unchanged generated sources. The driver's Home event did not change the
slider, so the test now dispatches native range input and verifies the
actual frame. A separate headless VLC 3.0.23 probe decoded both generated
AVI codecs. Interactive VLC sound, other installations, macOS and packaged
builds remain unverified. No real library was accessed for testing.

## 2026-12-28 — Finish the People setup and review screens

Replaced the shared filter cards in People with a single-folder summary
or aligned folder choices. Capture the displayed root when queuing.
Updated the queue view, portrait gallery, filters, review header and
navigation, component and desktop tests, spec, guides and acceptance criteria.

Checked the setup in light and dark browser views, including a narrow pane.
The full frontend suite passed 888 tests. After the final Back button
styling change, all 106 focused tests and the isolated Windows People
and media desktop cases passed. Verified the saved scope, reload and
resume, grouping, merge and reviewed tag edits with generated sources.
Production build and release preflight passed with the existing Vite
chunk-size warning. Full CI and packaged checks remain separate gates.

## 2026-12-28 — Verify desktop fixes and stabilize the tag test

PR 52 at `5bc9343` passed both desktop jobs, including the previously
failing Albums flow. GitHub reported hosted runner capacity cancellations
for macOS transport and preservation. No check was removed or made optional.

During local verification of the later People and AVI changes, one run
observed the exact tag chip before the native combobox input cleared.
The FilterPanel test now waits for both the empty and read-only states,
retaining the tag value and removal assertions. All 888 frontend tests
passed in the subsequent default run. TypeScript, changed file lint and
formatting, 22 release tests and `git diff --check` passed. Remote checks
on the earlier revision do not qualify these later local changes.

## 2026-12-28 — Show face scans in Activity

People now publishes the current request, scope, counts and cancel action
to the App, Activity button and drawer. The sidebar and job list count
queued and running face scans alongside file scans. The latest outcome
stays in the current window until the next scan or catalog change.
The existing worker, native scanner and recovery rules are unchanged.
Updated the spec, user guide, acceptance criteria and development notes.

All 99 focused frontend tests passed, including progress across navigation,
queued and running cancellation, and failure history. The isolated Windows
People case showed real worker progress in Activity and completion after
reload and resume with generated portraits. Changed-file lint, formatting,
production build, release preflight and `git diff --check` passed. Vite
still reports large chunks. Both-platform CI and packaging remain separate.

## 2026-12-28 — Keep desktop folder mocks out of startup

On PR 53 the macOS Favorites fixture could intercept settings reads with a
directory response. Wait for the enabled welcome button before installing
the picker mock in Favorites, control consistency, display menu, page chrome,
storage, timeline and viewer controls. All seven isolated Windows desktop
specs passed with generated fixtures. The original macOS workspace job also
reported hosted runner capacity failure. Fresh CI is required before merge.

## 2026-12-28 — Hide and merge people across pages

Added group checkboxes, a review for multiple people and bottom pagination
in People. Hidden matches use per-catalog, device-local preferences for the
explicitly chosen photo revisions, rotation versions and positions. They
can be restored in Hidden. Names and source files are unchanged by hiding.
The core People store, service, model, generated bindings and desktop adapter
validate each previous name and face position in one merge transaction.
Updated ADR 0104, the spec, user guide and acceptance cases.

The 24 catalog metadata tests passed, including mixed-name merge rollback.
The Windows People fixture passed with generated portraits, including hiding,
restoring, multi-selection, shared-photo conflict detection and scanning.
The preference cannot identify strangers in new photos. Recognition accuracy
and packaged builds remain unqualified.

## 2026-12-28 — Route gallery links and enforce guest permissions

The browser entry now separates gallery routes from desktop startup. The
sharing adapter, guest page, ShareDialog, guest inbox, viewer handoff and
typed IPC add custom passwords and dates, visible expiry, download controls
and optional private uploads. The server checks authorization on every
request. Re-encoded contributions stay in a bounded, session-only inbox.
Updated ADRs 0110 and 0111, dependency and release notes, guides, spec,
acceptance cases and test scripts. Kept desktop TLS proxy setup explicit.

All 897 frontend tests, 26 release and guest script tests, five native
sharing tests, TypeScript, lint, generated bindings, formatting, production
build and release preflight passed. Vite still reports large chunks. The
Windows Albums fixture passed with generated media and a loopback publisher.
A separate local Chrome HTTPS fixture opened the protected gallery directly
and through the desktop index fallback at desktop and mobile viewport widths.
It sent a generated JPEG and checked the owner inbox. The final temporary
copy change bounds handoffs per upload. External Save As, the owner’s actual
proxy, physical phones, wider exposure and installed packages remain untested.
Full GitHub CI is required before merge.

## 2026-12-28 — Manage active photo and album links

Added Shared to the sidebar. App, SharedPage and ShareDialog show the
owner’s reviewed photos, album name, gallery address, permissions and
expiry. The core library, generated bindings and native host retain a private
snapshot per active grant. Extension checks the prior expiry and both clocks,
preserves credentials and rejects ended grants. Confirmed deletion revokes
one link without changing albums, files or received uploads. The guest page
refreshes the authenticated deadline. Updated the guide, spec, development
checks, acceptance cases and ADR 0111. No permanent link history was added.

All 901 frontend tests, 27 script tests, six native sharing tests, 24 catalog
metadata tests, bindings, TypeScript, changed-file lint, Rust formatting,
Clippy, production build and release preflight passed. Vite reported large
chunks. Windows Albums and page chrome passed with disposable fixtures.
A local Chrome HTTPS check covered direct and fallback galleries, a live
extension to ten days and a private upload. Real proxy, phone and installed
package checks remain open. Full Windows and macOS CI is required before merge.

## 2026-12-28 — Focus project skills on Stillharbour development

Reviewed 285 repository skills and kept 20 for desktop development, catalog
queries, accessibility, testing, security review, CI and documentation.
[Project skills](SKILLS.md) ranks eight everyday choices and describes the
remaining twelve. Linked it from the documentation index and removed optional
references to retired skills from three retained guides.

Removed 265 folders from `.agents/skills`. Kept recovery copies locally and
verified all 1,483 removed file paths against the tracked inventory. Personal
and system skills are unchanged. Checked the 20 manifests, 43 supporting file
references, guide and index links, formatting and Git whitespace. No application
code or workflow changed. Native tests were outside this documentation and
tooling change. Full GitHub CI remains required before merge.

## 2026-12-28 — Keep AVI playback in Stillharbour

Added an optional Windows AVI decoder in `src-tauri/src/avi_worker.rs` and
`src-tauri/src/playback/embedded.rs`. Updated media admission, typed library
commands, generated bindings, IPC, the player and generated media fixtures.
The supervised worker uses the installed 64-bit LibVLC 3 runtime and a
read-only AVI handle. It returns bounded frames to the viewer. Direct playback
and the built-in Motion JPEG player remain available without that runtime.
[ADR 0100](decisions/ADR-0100-video-playback.md), dependency notes, format
coverage and the guides describe the limits.

The generated MPEG-4 Part 2 AVI decoded inside the Windows test app. A
separate worker probe exercised pause, mute, seek, resume and end of stream.
No user video was accessed. Actual codec coverage, audible output, macOS
and packaged builds still need qualification.

## 2026-12-28 — Give each published gallery its own address

Updated the desktop publisher, sharing server, gallery script, Share dialog,
photo viewer and related tests. Each gallery now has its own public path.
Copy link and Share gallery link include the private fragment. The public
identifier alone grants no access. Updated [ADR 0111](decisions/ADR-0111-guest-permissions.md)
and the sharing instructions. The configured HTTPS origin and proxy are
still required. The development server address cannot serve as a guest link.

Windows generated album and photo publication, native authorization tests,
guest script tests and a local HTTPS Chrome check passed. The Chrome check
covered the direct route and the frontend fallback at a phone viewport,
including password entry and private contributions. No public host, user
library or physical phone was used.

## 2026-12-28 — Check for changes before automatic scans

Updated the folder monitor, filename inventory, Windows directory reader,
revision comparison, scan service, catalog store, thumbnail jobs and tests.
The monitor uses the existing scan slot and read lease. It compares bounded
batches of native paths and revisions before admitting a scan job. A clean
root needs no job. A changed root still requires safe directory traversal
to reconcile removals. Only changed or stale files go through discovery,
and automatic preview generation selects pending work. Manual rescans and
recovery retain their existing scope.

The monitor regression covered a clean check, nested same-size edit,
addition, removal, empty directory and manual rescan. Reopening a temporary
NTFS catalog processed two changed photos and two previews while preserving
the unchanged original. The Windows library and media process suites passed
with two manual probes ignored. macOS filesystem verification remains open.

## 2026-12-28 — Autoplay and full screen for videos

Updated PhotoViewer, VideoPlayer, both AVI players and their tests.
Opening a video starts playback. All routes expose a full screen toggle,
preserve the player across full screen transitions and restore the viewer on
Escape. The Windows desktop test passed on generated MP4, Motion JPEG AVI
and MPEG-4 AVI files. The frontend tests covered Escape and navigation.
The gallery continues to request posters only.

## 2026-12-28 — Offer VLC in Open with and investigate PR checks

Added a video entry to Open with, a typed external playback request and a
fixed VLC adapter. The viewer pauses after a successful launch. The native
adapter checks the source and supplies a read-only handle and matching
demuxer. The Windows desktop test verified the menu. Frontend tests covered
success and failure. Separate VLC 3.0.23 probes decoded generated MP4 and
AVI files to the end with dummy outputs. The external graphical window and
macOS player were not exercised.

Local validation for the combined work passed on Windows. The frontend
suite passed all 905 tests, and the release policy suite passed 28. The
filtered core suite passed 260 with 13 ignored. Windows library and media
process integration passed 15 with two ignored. The app passed nine playback,
worker and sharing tests. TypeScript, ESLint, Rust formatting, Clippy, binding
consistency, Git whitespace checks, the production build and release preflight
passed. The production build retained its large-chunk warning.

GitHub reported that three macOS arm64 jobs for PR #53 could not acquire
a hosted runner. Retried the affected runs without changing any required
checks. The implementation is in `dfc4d32`. Require a green Windows and
macOS run on the updated PR head before merge. Release gates remain open.

## 2026-12-28 — Run one library activity at a time

The owner requested an Activity queue, then pause for each task and priority
controls for waiting work. Added the catalog scheduler and safe checkpoints in
`crates/core/src/library`, shared versus exclusive admissions in `jobs.rs`,
typed queue requests and status, Tauri face ticket polling and cancellation,
and controls in Activity, People, inspections and preparation. Updated the
desktop fixtures, frontend tests, specification, acceptance checks, guide,
development notes and [ADR 0112](decisions/ADR-0112-activity-queue.md).

First previews wait for discovery. The first eligible job runs when the
current owner finishes or acknowledges pause. A paused inspection keeps the
one unfinished inspection record allowed by schema 19. Other inspections
wait in memory until eligible. No queue replay or new mutation authority.

Windows validation used generated files. The frontend passed 909 tests,
release policies passed 28 and the filtered core suite passed 264 with 13
ignored. TypeScript, changed-file ESLint, Clippy, formatting and Git whitespace
checks passed. The Windows desktop Activity, People and library-maintenance
fixtures passed, including moving Storage ahead of a paused face scan.
The latter desktop run preceded the final per-photo progress timing and
same-root filter guard. The app passed both People checkpoint tests.
The prior PR head lost a macOS arm64 workspace runner. Retried the failed
workflow without changing required checks. Both-platform CI on the new head
is required before merge. Packaged and real-library testing remain outside
this evidence.

## 2026-12-28 — Save People results and scan changed photos

The owner requested reusable face scans, a full rerun, pause on People and
green GitHub checks. Added the schema 20 migration and derived results in
`catalog.rs`, `library/store/people_cache.rs`, library models and service.
Updated the bindings, Tauri scan ownership and checkpoints, People, Activity,
preview loading, catalog fixtures and Windows desktop scenarios. Updated the
specification, acceptance tests, decisions, guide, development and release
notes. See [ADR 0113](decisions/ADR-0113-people-scan-cache.md).

Each successful photo stores its revision, rotation, policy and suggested
positions with anonymous group IDs, including an empty result for no faces.
Full catalog copies contain this data. No portrait or recognition vector is
stored in that table. People reopens saved groups. **Scan changes** uses
the latest file scan and batches unchanged IDs. When matching new photos,
the worker rebuilds a reference from a saved position for each available
group in the loaded batch. **Rescan all** bypasses reuse. **Clear results**
keeps confirmed tags. Pause and resume use the same queue as Activity.

On generated Windows fixtures, all three desktop scenarios passed after
checking the visible portrait crop and its loaded image. They cover reload,
zero new detections for two unchanged photos, a forced rerun, pause and
resume in People, queue priority and Activity history. The filtered core
suite passed 313 tests with 13 ignored, the Windows library and media
integration suites passed 15 with two ignored, and three Tauri checkpoint
tests passed. The frontend passed 911 tests and release policies passed 28.
TypeScript, changed-file ESLint, formatting, Clippy, binding verification,
production build, release checks and Git whitespace checks passed.

GitHub reported no available hosted macOS arm64 workspace runner on
both attempts for the previous head. Require passing Windows and macOS
CI on the updated PR before merge. No real library, installed package or
signed release was tested. Older builds cannot open the upgraded catalog.

## 2026-12-28 — First-run services and hostname settings

Moved hostname preferences and desktop link management from Devices to
Settings. Devices now opens the hostname section directly. Updated App,
SettingsScreen, BackupScreen, ShareDialog, RootSetup and FirstRunWizard,
plus the guide, spec, acceptance, development, release and ADR 0110 text.

Added four opt-in switches and a catalog-local queue in setup preferences,
useFoundation, useSetupQueue and Activity. People and Duplicates use the
existing read-only scanners after indexing. Shared the exact-match defaults
with InspectionScreen. Backup and mobile sync queue setup reminders only.
SnapshotWorkflow clears the backup reminder after profile creation. No new
transfer authority, listener, schedule or original-file operation.

All 194 focused frontend tests passed after correcting an empty-preference
assertion. TypeScript, ESLint, Prettier and git diff --check passed.
React Doctor flagged one lookup in the fixed four-switch list. Kept the
bounded array. Prepared the pinned helpers and built the Windows test app.
The first queue smoke timed out on Photos. After waiting for the generated
gallery and isolating the driver port, setup-queue and utilities-scans both
passed. The native queue test seeds the saved requests, checks both scans
and reload, and verifies three generated originals. Component tests cover
the wizard itself. Production build and release preflight passed with the
existing Vite chunk warning. Both-platform CI and release gates remain open.

## 2026-12-28 — Photo metadata, toolbar and Canon CR2

Added a metadata issue and camera filter to the ordinary photo query,
saved searches and chips. Schema 20 stores reversible corrections and
history by photo revision. Updated catalog migration, metadata, indexing,
places, portable validation, IPC, the viewer and Inspector. Save checks
versions, updates tags and album assignment atomically, then returns to the
filtered list. Blank or partial reads stay distinct from confirmed missing
fields. Person names use photo tags. Face assignment stays in People.
See ADR 0114, the guide, specification and acceptance criteria.

Reviewed Dropbox and Wix layouts in Mobbin. Moved Filter beside search
and Import to the far right. Condensed DisplayPanel, ThumbnailScale and
LibraryHeader into an anchored layout with a sliders button. Added
bounded Windows CR2 embedded JPEG previews and EXIF extraction to the media
workers and documented the limit in FORMAT_SUPPORT.md. The pinned Canon
EOS 5D Mark III sample returned a 256 × 171 PNG and camera details. Its
digest was unchanged. No full RAW development or packaged qualification.

Earlier in this work the full frontend suite passed 895 tests. After UI
refinements 120 affected tests passed. Core catalog, migration, metadata,
location, worker, media and backup checks passed 149 tests with two ignored.
Media process and Windows library checks passed 14 with two ignored.
A follow-up core run passed 65 tests. The Windows desktop metadata-issues,
display-menu, utilities-scans and media-previews specs passed. The metadata
spec checked the same inspector scroll offset, one corrected result leaving
the list and unchanged generated sources. Both-platform CI remains required.

## 2026-12-28 — Project skills

Reviewed 285 repository skill folders against the desktop stack. Removed
272 under `.agents/skills` and retained 13 for UI, accessibility, Rust,
database work, testing, review, debugging and CI. Updated DEVELOPMENT.md.
Verified the tracked deletion set against Git and checked retained local
skill references. No application code depends on the removed files.
Personal and plugin installations were outside scope. No cost estimate
was measured. Normal CI remains the merge gate.

## 2026-12-28 — Settings reset

Added DangerZone, the typed foundation request and bindings, native
confirmation, application reset adapter, maintenance barrier and private
file validation. Documented the scope and recovery exclusions in ADR 0115,
the guide, specification, acceptance, development and release pages.
A reviewed reset clears the active catalog through SQLite, removes indexed
previews, clears settings and detaches a linked library. It retains the
catalog binding, recovery copies, OS credentials, backup repositories and
originals. Late failures warn that some cleanup may already have happened.

On Windows, 75 focused frontend tests, 30 core tests and eight shell tests
passed. Generated fixtures covered both catalog locations, refusal during
an unfinished file operation, stale selection, changed or linked settings,
preserved neighboring files and reopening the cleared catalog. The desktop
test exercises review, cancellation and a rejected phrase. No reset was
performed on a real library. Full native confirmation, failure injection
after catalog cleanup and packaged relaunch remain to be checked in
disposable Windows and macOS profiles before release.

Final Windows checks passed for the desktop test build and the reset,
metadata review and display menu specs. The reset review now scrolls the
confirmation controls into view and supports Escape. Rust formatting,
core and shell Clippy, binding drift, changed-file ESLint and Prettier,
local documentation links and Git whitespace checks passed. The production
frontend built with the existing large chunk warning. Release preflight
passed. Full GitHub CI on both platforms remains the merge gate.

## 2026-12-28 — Merge AVI playback and People updates

Merged `avi-playback-and-people-ui` at `bd8e87e` after checkpointing local
changes at `9182897`. The two histories share an identical tree at `3288b18`
and `1f15ed4`. Used that common content to distinguish squashed work from
new edits. The merge commit was created while resolution was in progress.
The follow-up resolves the remaining documentation and integration changes.

Combined the People cache and photo corrections in catalog schema 21.
Updated catalog startup, migrations, activation and regression fixtures,
incremental metadata refresh and generated bindings. Both version 20
layouts require a full schema match and an independent pre-upgrade copy.
Kept first-run opt-ins in App and People. A running scan uses the ordinary
Activity entry once. Kept sharing and received uploads in Settings, link
management on Shared and a reset warning about temporary uploads. Preserved
the 13 project skills, reconciled SKILLS.md and assigned the local metadata
and reset decisions numbers 0114 and 0115 to avoid duplicate IDs.

TypeScript, affected ESLint and Prettier, Rust formatting and core Clippy
passed. The affected frontend run passed 256 tests and a subsequent focused
run passed 111. The Windows Rust run passed 165 tests with two ignored.
Generated catalogs retained history, corrections and saved matches across
both version 20 upgrades. Tampered layouts were rejected. No real library
was opened. Full Windows and macOS CI and packaged acceptance remain open.

The final Windows run passed all six desktop specs for setup, metadata,
reset cancellation, People, media previews and utilities. All 17 shell
tests, six guest gallery tests and 15 integration tests passed, with two
additional integration probes ignored. The bindings check, production
build and release preflight passed with the existing bundle size warning.
Checked local documentation links and the skill inventory. Trimmed a
trailing blank line from the retained database migration skill so that
Git whitespace checks pass against both branches. A fresh fetch confirmed
the source tip was still `bd8e87e`.

## 2026-12-28 — Restore the Windows taskbar icon

The main window supplied a small title-bar icon but returned no large
icon to Windows. Setting the large icon after showing the window still
left a generic taskbar button in development. Updated `src-tauri/src/main.rs`
and added `src-tauri/src/taskbar_icon.rs` to attach the executable's
existing icon before the window first appears. Windows manages the shared
icon. A missing resource does not prevent launch. Added a hidden-window
regression test and updated `CODEX_SPEC.md` and `ACCEPTANCE_TESTS.md`.

Verified the actual Windows taskbar button before and after the startup
change. The development app now shows the Stillharbour logo.
An isolated Windows desktop-test launch also showed the logo after
minimize and restore. The native WebDriver probe confirmed both icon
sizes in all three states. All 24 shell tests, shell Clippy, Rust formatting,
documentation formatting and Git whitespace checks passed. Restored the
production frontend and passed release preflight with the existing Vite
chunk size warning. Packaged installer verification and full CI remain open.

## 2026-12-29 — Recover missing MP4 gallery thumbnails

Reproduced the reported preview error with a generated HEVC MP4. The
screenshot did not identify the original codec. Updated the core video
reader to locate the first indexed sync sample even after a leading delta
frame. The Windows desktop worker can pass one self-contained sample to
the installed LibVLC 3 decoder when the built-in path cannot decode it.
Two timestamps reference the same bytes to make LibVLC display HEVC.
The original stays read-only. Unavailable posters now suggest opening
the video to try playback. Updated the cache policy and generated bindings
so old failures retry and successful previews remain available.

Changed the core media worker, ISO sample reader, library cache and media
fixture, the Windows worker and startup dispatch, and the desktop media
test. Updated build capabilities, format limits, acceptance and ADR 0099.
The first compile needed an explicit scale parameter type. Regenerated
bindings after the initial check reported stale output. Both rechecks passed.

All 11 focused core tests, 24 desktop shell tests and three Windows library
tests passed. A fresh Windows desktop test verified the rotated HEVC poster,
H.264 playback and seeking, AVI playback and five unchanged fixture files.
Separate generated MPEG-4 Part 2 and HEVC MP4 probes passed all five
thumbnail sizes. A 10-bit PQ movie stayed unsupported. Core and shell Clippy,
Rust formatting, ESLint, Prettier, Git whitespace, production frontend build
and release preflight passed with the existing Vite chunk warning. No user
video was read. Native macOS, full CI and packaged qualification remain open.

## 2026-12-29 — 10-bit HDR video thumbnails

Added Windows gallery previews for 10-bit HEVC with consistent limited-range
BT.2020 PQ or HLG tags. The core video and sample readers check the sequence
header, container and selected keyframe. Pinned oxideav-bitstream 0.0.7 and
included its MIT notice. The Windows worker requests native 10-bit planes
from the installed LibVLC 3 runtime, then tone-maps a single frame to sRGB.
Playback and originals are unchanged. The library cache and generated bindings
use v11 to retry failed previews and retain successful earlier thumbnails.
Updated the media fixture, desktop and worker tests, product and format
requirements, dependency and development notes, acceptance criteria,
release status and ADR 0099.

The first build caught an incomplete decoder signature change. Clippy
requested fixed-size colour pairs and shorter equivalent float literals.
The first desktop run could not attach after Cargo rebuilt the app for
the worker test. Building the instrumented app last resolved it. The Windows gallery test then verified PQ, HLG,
rotated HEVC, AVC and AVI behaviour and seven unchanged files. The native
colour test matched the PQ and HLG references and checked reduced frames.
Separate generated MP4 probes passed at all five sizes and 10-bit BT.709
SDR stayed outside this path. The final development worker produced the
same PNG bytes as the instrumented desktop at all five sizes for both
generated HDR MP4s.

All 14 focused core tests, 26 shell tests and three Windows library tests
passed. Core and desktop Clippy, Rust formatting, generated bindings,
ESLint, Prettier, Git whitespace, production frontend build and release
preflight passed with the existing Vite chunk warning.

Only generated media was used. Dynamic HDR, HDR output and macOS decoding
are outside this change. Full CI and packaged qualification remain open.

## 2026-12-29 — Video support check and notification

Added a typed foundation check in the core contract, generated bindings and
desktop dispatch. The Windows playback adapter runs a five-second, single
worker check of the installed LibVLC 3 ABI and required plug-ins without
media input. The external player check uses the existing standard paths.
App, AssetBrowser, VideoSupport, IPC and the video viewer share one result
per session and query the WebView for direct MP4 codec capabilities.
A dismissible notice offers recheck and a confirmed VideoLAN link.
It distinguishes an unavailable decoder from a missing player and gives
no installation diagnosis on timeout. Earlier failed previews can be
regenerated from Settings. Updated the spec, acceptance, format, dependency
and development notes and ADR 0100.

The real Windows decoder check and HDR worker tests passed, along with
eight focused shell tests and 109 frontend tests. The instrumented Windows
media test simulated missing VLC, checked again against the real host and
verified dismissal and playback. No software was installed and no external
site was opened by the app. Desktop Clippy, Rust formatting, bindings, ESLint,
production frontend build and release preflight passed. Native macOS, CI
and packaged checks remain open. Player capability reports are advisory.

## 2026-12-29 — Pause video by clicking the picture

Updated VideoPlayer and its AVI components to toggle pause and resume from
the picture, keeping separate play, seek, audio and full screen controls.
The AVI picture target uses the same action as its transport button.
Updated component and desktop tests, product and format documentation,
acceptance criteria and ADR 0100.

All 147 focused frontend tests passed. The Windows media test exercised
MP4 picture clicks, seek and full screen, embedded AVI picture pause and
seven unchanged generated files. A separate headless Edge check on the
generated MP4 verified that pointer clicks at the centre and edge toggled
once and the native play control did not also trigger the picture handler.
ESLint, production frontend build and release preflight passed with the
existing Vite chunk warning. macOS, full CI and packaged checks remain open.

## 2026-12-29 — Accelerate People and group different poses

Updated the People worker, inference and grouping modules, scan recovery,
People and Activity summaries, the Rust detection cache policy and their
tests. Prefer local WebGL and reload weights on CPU for the rest of the
worker after a graphics failure. Retry the same pixels before publishing
any results. Compare up to three distinct examples with a fixed first face.
Rebuild references by photo, without storing descriptors. A requested scan
replaces older suggestions under policy v2. Reviewed names, positions,
originals and sidecars are unchanged. Updated the spec, acceptance,
dependency and development notes and ADRs 0104 and 0113.

All 143 focused Vitest checks passed, including both new suites after matching
the repository's `.test.tsx` discovery pattern. The core cache regression,
Clippy for the core library, Rust formatting, focused ESLint, TypeScript,
production frontend build and release preflight passed. Vite retained its
existing chunk warning. The normal Windows desktop People test passed with
WebGL. A browser flag left WebGL available, so a separate test build denied
WebGL in its worker and verified CPU in Activity and People. Both runs used
generated portraits and tested grouping, interruption, resume and tagging.
An Edge probe initially timed out on context loss during drawing. After
adding a context-loss listener, loss between photos and mid-draw both
recovered on CPU. A synthetic warm worker benchmark covered detection and
one saved box only. Real-library throughput, recognition accuracy, macOS,
full CI and packaged verification remain open.

## 2026-12-29 — Keep hostnames and simplify standard web addresses

Updated MobileSetup, setup preferences, first-run review, Devices and
ShareDialog. Switching providers keeps the hostname and port and clears
stale DNS feedback. New addresses default to HTTPS on 443. HTTP on 80
can be saved with an encryption warning. Custom HTTPS ports remain intact.
The native sharing adapter and request checks accept the default HTTPS
origin with or without an explicit 443 and produce portless links. HTTP
cannot publish a gallery. The proxy, loopback listener and separate
test-only mobile receiver remain independently configured. Updated the
spec, acceptance, development and user guides and ADR 0110.

All 119 focused frontend tests, six guest gallery tests, eight Rust sharing
tests and two native contract tests passed. A generated Edge form check
verified pointer selection, reload, port display and layout at 360, 580 and
940 pixels. Fixed the custom field alignment and repeated the check.
TypeScript, focused ESLint, desktop Clippy, Rust formatting, production
frontend build and release preflight passed with the existing Vite chunk
warning. No DNS provider, live proxy, real library or phone was contacted.
Native end-to-end, macOS, full CI and packaged checks remain open.

## 2026-12-29 — Separate the local sharing port from the HTTPS address

Added Local proxy port to MobileSetup, first-run review, catalog-scoped
preferences and ShareDialog. The generated share publication request and
native dispatch carry a validated port independently of the external
origin. The sharing server still binds IPv4 loopback only on publication.
Earlier settings and requests default to 47831. A bind failure retains
the draft. Active links keep their listener and block conflicting ports.
Updated ADR 0110, the spec, acceptance checks, user and development guides.

All 120 focused Vitest, six guest gallery and ten Rust sharing tests passed.
The isolated Edge form used xyz.com with HTTPS on 443 and a local port of 8132. It verified provider changes, reload and narrow layouts without
contacting the example host. A Rust test on a temporary loopback port
verified occupied-port retry, serving an approved fixture, endpoint isolation
and listener shutdown. Binding generation and verification, TypeScript,
ESLint, Rust formatting, desktop Clippy, production build and release
preflight passed with the existing Vite chunk warning. Live proxy and
certificate verification, native end-to-end, macOS and full CI remain open.

## 2026-12-29 — Stop repeated Import destination sections in Settings

Import destination and Danger zone shared a React key. Gave each section
a distinct key scoped to the catalog in SettingsScreen.tsx. The regression
in SettingsScreen.test.tsx reproduced 25 headings after 24 updates before
the fix. Updated the specification and acceptance checks.

All 83 focused frontend tests passed. An isolated Edge check with generated
data confirmed one form after 24 updates, no implicit save and a fresh
selection on catalog change. Focused ESLint, the production frontend build
and release preflight passed with the existing Vite chunk warning. No
library data changed. Native desktop, macOS and full CI checks remain open.

## 2026-12-29 — Show confirmed face names when opening photos

PhotoViewer now places compact name labels below saved faces on loaded
previews and originals. FaceNames and its layout helper account for the
centred preview square, zoom, rotation, nearby labels and frame edges.
ViewerHeader can hide names for this session. OriginalPhoto and ViewerImage
render the overlay only over loaded pixels. Inspector and the viewer share
one detail read through useViewerDetail. A failed refresh removes the
labels and retains the open editor for retry. No new recognition, database
changes or file writes. Updated the spec, guide and acceptance checks.

All 141 focused Vitest cases and focused ESLint passed. An isolated Windows
desktop build passed the People test with generated portraits. Checked
both names before and after opening Info and measured their positions
against the numbered outlines before and after zooming. Reviewed the
screenshot, adjusted the radius and text size and repeated the native test.
The fixture verified all three source files. The production frontend build
and release preflight passed with the existing Vite chunk warning. macOS,
packaged verification and full CI remain open.

## 2026-12-29 — Resolve PR #54 conflicts after the PR #53 squash

Git reported 42 conflicting paths against main. Verified that the tree of
main's squash `b06c930` matches `bd8e87e`, already integrated by `e9c0154`.
Merge `4b685a0` records main as a parent and has the exact tree of the
previous branch head `d2bf5b4`. A second merge simulation was clean and
the branch whitespace check passed.

Only this log changed after the merge. No application or test inputs
changed, so local runtime tests were not repeated. Full Windows and macOS
CI remain required before PR #54 can merge.

## 2026-12-29 — Repair the desktop checks for PR #54

Four Windows failures in run `52516092651` compared schema 21 with 20.
Foundation and the M5 metadata helpers now share an independent schema 21
expectation for startup, journal and export checks. A generated utility
run also confirmed that native completion can precede the rendered report.
The utility test waits for Scan details before checking focus and scroll
position. Updated the development notes. No application code, migration,
timeout or CI gate changed.

An isolated Windows build passed all 12 applicable cases across Foundation,
Map, metadata export and utility scans. The 16 macOS-only cases were skipped
on Windows. Utility scans passed a second run. All 79 focused Vitest cases,
ESLint, formatting, whitespace, the restored production frontend build and
release preflight passed with the existing Vite chunk warning. GitHub reported
hosted runner capacity cancellations for the earlier macOS jobs. Fresh CI on
both platforms remains required.

## 2026-12-29 — Let generated import previews settle before cleanup

Run 52523010743 passed the earlier Windows failures and exposed an active
thumbnail job during Foundation fixture cleanup. The first retry-only local
run also caught a cache conflict. Both import cases in foundation.e2e.mjs
now wait for thumbnail work to settle before requesting native maintenance.
Only a typed busy response can retry. The original conflict, identity and
preservation assertions still apply. Updated DEVELOPMENT.md.

The isolated Windows Foundation rerun passed nine cases with 16 macOS-only
skips. ESLint, Prettier and whitespace checks passed. No production change.
GitHub reported hosted runner capacity cancellations for macOS desktop and
quality. Both platforms must still pass CI before merge.

## 2026-12-29 — Web server switch and browser login

Added Settings → Web server and Login password, typed IPC and a separate
owner route at the configured HTTPS root. Updated MobileSetup, SettingsScreen,
the reset warning, core bindings, native dispatch and sharing adapters.
The desktop starts with login off. Password verification and browser grants
stay in memory. Changing the password or disabling login revokes browser
access independently of guest links. The browser can view re-encoded cached
previews only. ADR 0116, the specification, acceptance tests, user guide
and development proxy instructions record the scope and trust boundary.

Windows validation passed the 82 focused frontend tests and then all 958
Vitest tests. The 31 release and browser tests, 13 native sharing and
admission tests, Clippy with warnings denied, bindings, project formatting,
ESLint, git diff --check, production frontend build and release preflight
passed. Vite still warns about chunk size.
The isolated desktop Albums fixture exercised owner login, password rotation
and guest coexistence with 31 generated sources verified unchanged. A separate
temporary Windows Settings and Edge run enabled login at a custom HTTPS port
through a loopback proxy, viewed a preview, signed out and stopped the server.
An initial empty-catalog probe had no images. The generated catalog rerun
passed. No real library or public endpoint was used.

The proxy and trusted certificate are provisioned separately. The app must
stay running. External network deployment, macOS and packaged validation
remain open. Hosted checks on the earlier CI fixes do not cover this change.

## 2026-12-29 — Address the Windows workspace failure on PR 54

Foundation run 52531628384 hit a Windows sharing violation during the
generated rename coordination test. A completed scan row can appear while
a thumbnail worker still holds a file. The rename coordination fixture now
waits for its workers to release their library references within the existing
deadline before undo review. Updated Development testing guidance. Production
locking, assertions and original operations are unchanged.

The exact test passed on three consecutive local Windows runs with the CI
feature set. On the earlier revision, both desktop jobs passed. GitHub
reported hosted runner capacity problems for the cancelled macOS workspace
job. Both target platforms still require fresh CI on these changes.

## 2026-12-29 — Use Settings for sharing, local login and browser routing

Replaced the sharing environment setting with the saved HTTPS address from
Settings → Hostname. Updated the core request model and generated bindings,
Tauri dispatch and sharing adapter, ShareDialog, MobileSetup, WebServerSettings,
the browser clients, Vite and their tests. Native review binds the approved
origin to the draft. Changing the hostname or port never moves an active
gallery. The forwarding rules, specification, acceptance criteria, guide,
decision index and ADRs 0110 and 0116 now describe the same setup.

The reported default port refused connections with no listener running.
The owner can now enable password-protected direct loopback login even
without a hostname. Network access still requires the saved HTTPS address
and a trusted proxy. The switch starts off. Settings separates the two URLs.
The browser bootstrap now recognises a guest fragment after a path rewrite
and keeps ordinary browsers out of the desktop catalog. A wrong frontend
target gives routing help. The gallery probes readiness without credentials.

Windows checks passed 12 native sharing tests, 32 release and browser tests,
bindings drift, Rust formatting and Clippy, TypeScript, ESLint, Prettier,
the production build and release preflight. Vite retains its chunk warning.
An initial assertion ran before the failed bind released the settings lock.
The test now waits for the effect. Two UI tests timed out during parallel
native builds and passed in a fresh 139-test consumer run. All 967 Vitest
tests then passed together. Changed documentation links and git diff --check
also passed.

The isolated desktop Albums fixture checked login, guest access and
revocation with 31 generated sources unchanged. A temporary Edge test
used the built frontend, a disposable local TLS proxy and generated media.
It opened a single shared image and its detail, verified a misrouted page,
denied an HTML readiness response, then loaded the image through a rewritten
path after correcting the route. Direct and proxied owner login, preview,
sign-out and server shutdown passed. No real library or deployed proxy was
tested. External DNS, TLS, installed builds and both-platform CI remain
separate gates.
