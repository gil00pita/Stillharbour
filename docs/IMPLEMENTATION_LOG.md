# Implementation log

Records after the current-documentation cleanup belong here. The complete earlier
history, including failed checks and incomplete gates, is preserved in the
[2026-11-09 archive](changelog/2026-11-09/docs/IMPLEMENTATION_LOG.md).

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
