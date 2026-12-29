# Development

Read [build capabilities](CODEX_SPEC.md), [architecture](ARCHITECTURE.md), the
[preservation contract](PRESERVATION_CONTRACT.md) and [AGENTS.md](../AGENTS.md)
before changing native behavior. Use disposable generated media for tests.

## Project skills

The 13 versioned directories under [`.agents/skills`](../.agents/skills/)
cover Chakra UI, accessibility, responsive layout, React, TypeScript, Rust,
SQLite migration practices, testing, debugging, code review and GitHub
Actions. They are optional development references. The application and its
build do not load them. Previous project skills remain in Git history.
Personal, system and plugin skills are managed separately, so the full
skill picker may list additional entries even in a new session.

## Setup

CI uses Node.js 24 and Python 3.13. The repository requires Node.js
`^22.22.2 || ^24.15.0 || >=26.0.0` (including jsdom’s test-runtime floor),
npm 11.16.0 and Rust 1.99.1. Use the pinned npm package manager and Rust toolchain.
Install the native [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
for the target platform; Python 3 is also used by helper/fixture tooling.

```sh
npm ci
npm run desktop:dev
```

`desktop:dev` verifies installed restic and rclone executables before starting
Tauri. For missing helpers it uses the worktree's ignored `.context/m4-helpers`
cache or downloads the pinned host archives over HTTPS, then checks both archive
and executable hashes. Installed helpers need no network or archive cache.
Changed or linked executables block startup. Review them before replacement.
Keep TLS and checksum verification enabled.

For standalone builds or to prepare a worktree ahead of time, run
`node scripts/backup-helpers.mjs --download` followed by
`node scripts/backup-helpers.mjs --check`. Builds and release checks only
verify installed helpers. See [dependencies](DEPENDENCIES.md) for the pins.

`desktop:dev` starts the native app and Vite. It uses `CONDUCTOR_PORT` when set,
otherwise port 1420. The desktop Vite cache and lock are separate from
`npm run dev`, so both servers can run on different ports. Vite ignores Cargo's
`target` output. A frontend-only `npm run dev` cannot provide native catalog
or filesystem behavior. Ordinary browser visits show instructions for the
login or gallery URL. Only Tauri starts the catalog.

### Development catalog

`npm run desktop:dev` reuses the same local catalog and preview cache across
restarts and worktrees for your OS account. Close the running dev app before
switching worktrees. The catalog allows one owner at a time.

- Windows uses `%LOCALAPPDATA%\local.stillharbour.foundation.dev`.
- macOS uses `~/Library/Application Support/local.stillharbour.foundation.dev`.

These directories retain existing catalogs and the startup link for new ones.
For new setup choose an empty generated local folder and a layout, confirm
creation, reopen the app and import generated sources. The live catalog and
cache are under `.stillharbour` beside Photos. Exercise **Import existing
library** with a generated container using another path. Check that only
Photos joins the local list, then request a scan separately. Desktop automation starts
with an isolated provisioned catalog for import tests. Earlier worktree catalogs in
`.context/native-data` stay in place. Their native identity checks bind them
to the original location, so the app does not move or import them. Packaged
release builds keep their existing data directory and desktop automation
continues to use isolated fixtures. Do not automate a personal catalog.

## Commands

| Command                                                      | Purpose                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `npm run desktop:dev`                                        | Native development application                                                                               |
| `npm run build`                                              | Strict frontend compilation and production frontend output                                                   |
| `npm run typecheck` / `npm run lint`                         | TypeScript and ESLint                                                                                        |
| `npm test -- <path>`                                         | Focused Vitest cases                                                                                         |
| `npm run bindings:check`                                     | Generated Rust/TypeScript IPC drift                                                                          |
| `npm run check`                                              | Formatting, lint, types, frontend cases, release/dependency policy, bindings, Rust matrix and frontend build |
| `npm run desktop:test:build`                                 | Instrumented debug native app with generated-fixture features                                                |
| `npm run desktop:test`                                       | Default native WebView suite                                                                                 |
| `npm run desktop:test:catalog`                               | Separate three-process catalog activation/recovery suite                                                     |
| `npm run desktop:test:formats`                               | Separate native format/viewer suite                                                                          |
| `npm run desktop:test:map` / `npm run desktop:test:metadata` | Isolated generated map/metadata harnesses                                                                    |
| `npm run desktop:test:albums`                                | Isolated generated Albums harness                                                                            |
| `npm run desktop:build`                                      | Normal unsigned macOS `.app` bundle; not a Windows installer command                                         |
| `npm run test:release` / `npm run release:check`             | Policy regressions / production-resource and feature preflight                                               |
| `npm run release:smoke -- <executable>`                      | Built-worker and in-memory SQLite probe without a user catalog                                               |
| `npm run native:cross-volume`                                | Platform-specific generated cross-volume fixtures                                                            |

The scripts in [package.json](../package.json) and [scripts/](../scripts) are the
command reference. Format/performance/transport probes have separate owned
fixture and external-endpoint requirements; historical invocations are preserved
in the [changelog](changelog/README.md), not ordinary setup instructions.

## Tagged test installers

Push a numeric `vMAJOR.MINOR.PATCH` tag on a commit containing the
[installer workflow](../.github/workflows/installers.yml). For example,
to build version 1.2.3 from the current commit, use an unused tag:

```sh
git tag v1.2.3
git push origin refs/tags/v1.2.3
```

Open **Actions → Stillharbour test installers → the tag run → Artifacts**.
The Windows x64 job uploads an unsigned NSIS `-setup.exe`. The Apple Silicon
job uploads a `.dmg` with an ad-hoc signed app. Neither requires signing
credentials. The OS may warn or block installation. Branch pushes, tag
deletions and prerelease tags such as `v1.2.3-rc.1` do not build installers.

Each runner prepares the pinned helpers and runs the default Tauri build
with the tag version, leaving tracked manifests unchanged. Upload requires
`npm run release:check` and `npm run release:smoke` on that platform's built
executable. Check both jobs, as one artifact can be available while the other
job fails. The workflow creates no GitHub Release and leaves the
[release gates](RELEASE_STATUS.md) in place.

## Validation and CI

Choose checks for changed behavior and consumers, including shared dependencies.
Run `git diff --check` for every change and Prettier on changed supported files.

In generated rename coordination tests, wait for the scan and thumbnail
workers to release their library references before reviewing undo. A
completed scan row alone does not guarantee that Windows file handles
have closed. Keep the fixture timeout and production lock checks in place.

| Change                                                            | Local validation                                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Documentation only                                                | Formatting, local links/anchors, paths, commands and whitespace                                         |
| UI behavior                                                       | Types, lint, affected component/consumer cases and focused native smoke when native interaction changes |
| Shared theme/types, IPC, dependencies or build inputs             | Broader affected consumers, frontend build, IPC drift where relevant and affected native/Rust checks    |
| Rust logic                                                        | Rust formatting, affected Clippy package/targets/features and domain tests/callers                      |
| Filesystem mutations, recovery, catalog migrations or permissions | Applicable preservation, failure/recovery and generated native checks                                   |
| Release or milestone qualification                                | Complete applicable acceptance and both target-platform gates                                           |

Use focused checks while developing. Reserve `npm run check` and complete native/
transport suites for CI, broad changes or explicit qualification. Reuse a passing
result only while its relevant code, dependencies and build inputs are unchanged;
identify reused evidence separately from fresh runs. Rerun after relevant edits
or failures. Never invent a pass or call browser checks native desktop evidence.

Before merging, require these checks for the current head and an up-to-date base:

- `native (macos-15)`
- `native (windows-latest)`
- `transports (macos-15)`
- `transports (windows-latest)`

[Foundation CI](../.github/workflows/check.yml) runs four independent jobs on
each platform. The two `native` checks report the results. Each requires all
four jobs for its own platform to succeed. Open the failed job to see its
logs. Each job uploads available evidence as `native-evidence-<job-id>`,
for example `native-evidence-macos-desktop`.

| Job suffix     | Checks                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `workspace`    | `npm run rust:check -- --tests-only` runs the full Rust workspace test suite                        |
| `quality`      | npm and Cargo audits, `npm run check:frontend`, bindings, Rust lint, production build and preflight |
| `preservation` | Explicit native recovery, catalog, transfer and cross-volume fixtures                               |
| `desktop`      | Instrumented desktop build, WebView tests and three-launch catalog tests in order                   |

Locally, `npm run check` still runs the full aggregate in sequence.
The preservation jobs run `python -B -m unittest discover -s scripts/cross-volume`
before the native cross-volume test. The unit tests simulate disk commands.
On macOS, the native fixture retries a busy APFS image detach up to five
times with a total delay of 7.75 seconds. Each attempt checks the generated
image identity and its current device association. An ownership mismatch,
another error or a persistent busy device stops cleanup and fails the job.
Inspect `.context/cross-volume/<run-id>/report.json` for the copy receipt
and cleanup result. A successful copy alone cannot pass the job.

`npm run check:frontend` runs formatting, lint, strict types, Vitest and
release policy tests. `npm run rust:check -- --lint-only` runs rustfmt and
both Clippy configurations. The [workflow tests](../scripts/tests/foundation-workflow.test.mjs)
compare the jobs with the local aggregate on both platforms.

[Transport CI](../.github/workflows/m4-transports.yml) supplies the separate
disposable transport matrix. Keep both platforms, evidence uploads and required
gates; canceled/pending runs are not passes. Live branch protection is a repository
setting, not a consequence of a committed workflow.

## Video and color fixtures

Use the [generated clips](../crates/core/tests/fixtures/README.md) and the
in-memory tagged JPEG. Run the worker and library checks with the pinned
Rust toolchain. After building the instrumented desktop app, run the
[media test](../tests/desktop/media-previews.e2e.mjs). The disposable MP4
has a 3 MiB padding box before its movie index to exercise playback across
range requests. It contains a generated AAC tone. Automation mutes playback.
If direct Motion JPEG AVI playback fails, the desktop test checks that the
alternate viewer advances to a distinct frame and seeks back. On Windows
with 64-bit VLC 3 in Program Files, the generated MPEG-4 Part 2 AVI must
render inside Stillharbour. Exercise **Open with → VLC** separately using
generated media. Verify automatic playback and the full screen toggle on
each path. The native monitor regression uses a temporary folder. Run
`cargo test --locked -p stillharbour-core --lib monitor_skips_clean_launch`.
Verify audible output separately on each target. Restore the production
frontend build and run release preflight after desktop testing.

```sh
cargo test --locked -p stillharbour-core --features fixture-probes --lib -- media:: playback::
cargo test --locked -p stillharbour --bin stillharbour -- playback::
npm test -- src/components/PhotoViewer src/components/OriginalPhoto src/components/VideoSupport src/components/AssetBrowser src/components/VideoPlayer src/components/ActivityDrawer src/library/media-details.test.tsx
cargo test --locked -p stillharbour-core --features fixture-probes --test media_process --test windows_library
cargo build --locked -p stillharbour-core --bin stillharbour-media-worker
npm run desktop:test:build
node node_modules/@wdio/cli/bin/wdio.js run wdio.conf.mjs --spec tests/desktop/media-previews.e2e.mjs
npm run build
npm run release:check
```

On Windows with 64-bit VLC 3 in Program Files, run the decoder check and
the colour check against generated HEVC PQ and HLG clips. The first checks
the worker without a media handle. The second passes a read-only fixture
handle. The desktop media test simulates missing VLC once before repeating
the check against the real installation. It also tests picture clicks.
Use an isolated target if another app session is open. Run this before building the instrumented desktop,
since Cargo may rebuild the executable.

```sh
cargo test --locked -p stillharbour --test hdr_posters -- --ignored
```

### FFmpeg fixture probe

The generated `crates/core/tests/fixtures/generated-camera.mts` clip uses
the same extension as a TypeScript module. Prettier and ESLint skip that
exact binary path. Keep its [checksum](../crates/core/tests/fixtures/README.md#playback-and-camera-containers)
and the media tests in sync if the sample changes.

On Windows x64 with the MSVC toolchain and Windows tar, save the
[pinned shared SDK archive](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-20-12-53/ffmpeg-n8.1.4-43-gfc652537fd-win64-lgpl-shared-8.1.zip)
as `.context/video-probe/ffmpeg.zip`. Run from the repository root.

```sh
node scripts/ffmpeg-probe.mjs
```

The [runner](../scripts/ffmpeg-probe.mjs) verifies the
[archive hash](DEPENDENCIES.md#ffmpeg-fixture-sdk) before extraction,
uses a temporary SDK and a separate Cargo target under `.context/video-probe`,
and removes the temporary SDK on exit. The tests launch short-lived workers
on generated inputs only. The [catalog test](../crates/core/tests/ffmpeg_probe/catalog.rs)
stages the worker and its six runtime DLLs together in a private temporary
directory so the supervisor can clear the environment as usual. It scans
a separate disposable folder, reopens the catalog, checks thumbnail reuse
and simulates an external replacement. The MKV and WebM cases use an explicit
filter and deliberately swap two filename suffixes. The HEVC scan includes
[Main 10 samples](../crates/core/tests/fixtures/README.md#hevc-main-10)
with SDR, PQ and HLG frame tags. Keep the experimental libraries and
`ffmpeg-probe` feature out of desktop builds. No SDK is needed for
default builds or the regular fixture suite.

The [copy tests](../crates/core/tests/ffmpeg_probe/playback.rs) use the
pinned SDK executables only to inspect disposable generated files. They
check packet preservation, seeking, duration and decoded sound. The runner
also exercises stalled and oversized worker output and a process memory
limit in separate child processes. Allow at least 12 seconds for the timeout.

Run `node scripts/ffmpeg-probe.mjs --benchmark` with Python 3 on Windows
x64 for the optional [4K comparison](../scripts/ffmpeg-benchmark.py).
Use an idle machine. The script creates a disposable two-frame HEVC MOV,
checks the source hash and measures five separate process launches per case.
The worker tests include scaling and PNG encoding. The CLI tests compare
full-resolution software and D3D11VA decoding with matching pixel formats.
Only the CLI tests use GPU acceleration. Record an unavailable GPU explicitly.
Rebuild the ordinary media worker before desktop checks as shown above.

## Windows indexing probe

Run the following command in a Windows checkout to measure a first scan of
eight generated 4000 × 3000 JPEG files in a temporary library.

```sh
cargo test -p stillharbour-core --features fixture-probes --test windows_library generated_indexing_without_previews -- --ignored --nocapture
```

The timer starts at registration and stops when indexing finishes. Fixture
creation and preview generation are excluded from that interval. The probe
verifies dimensions, indexing counts and an empty preview cache before
releasing the initial job. It then times the 256-pixel preview pass and a
second, cached pass separately, checks counts and compares source bytes.
Use the same host and build profile for comparisons. Development builds
optimise the image codecs and resizer. A short generated run cannot predict
total library time or packaged performance.

## Windows gallery cache probe

Run this check on the same Windows host and build profile before and after
changes to thumbnail delivery.

```sh
cargo test --locked -p stillharbour-core --test windows_library generated_gallery_cache_reads -- --ignored --nocapture
```

The [probe](../crates/core/tests/windows_library.rs) generates 32 JPEGs in a
temporary library, waits for thumbnail generation and reopens the catalog.
It reports the median of 11 passes, each comprising a cache lookup and 32
serial reads of the 256-pixel previews. It also checks the original bytes.
The timings exclude indexing, generation, the Photos query, WebView transport,
image decoding and painting.

## Native map handoff readiness

Use the map handoff helper to check the current Map button and click it in the
same WebView evaluation. `waitForEnabled()` followed by the embedded driver's
click spans separate turns: a catalog/map refresh may disable the button in
between, and the driver's DOM click silently does nothing. Never force-enable
it or retry an activation already dispatched. Poll only while the action is
missing/disabled, then require the Photos scope chip. This is synthetic handler
activation, not proof of physical pointer delivery; retain the native chip hit
geometry, exact scope, clear/search-retention and generated-source audits.
CI uploads `.context/map-photos/` screenshots and the final preservation receipt.

## Component overlay tests

The shared filter sidebar handles Escape from focused children as well as native
dialog cancellation, preserving busy-state and focus-return rules. Native metadata
tests check that the bundled Lucide select indicator loads, not a data URI.

The [Tag keyboard tests](../src/components/FilterPanel/FilterPanel.test.tsx)
exercise Escape both during popup mounting and after the options appear.
One case holds animation frames so the input must handle Escape before
the popup registers its document listener. Run both cases with
`npm test -- src/components/FilterPanel/FilterPanel.test.tsx -t "dismisses .*suggestions before"`.

Activity opens a native modal drawer. Check Escape and close-button dismissal,
focus return and preservation of the visible workspace. Exercise the thumbnail
menu under Settings → Preview cache. Focus the trigger before ArrowDown and
wait for the highlighted library before Enter. Opening the menu must not
submit a task. Run the focused tests with
`npm test -- src/components/ActivityDrawer src/components/ThumbnailJobAction src/components/App/App.test.tsx`.

After closing a popover that restores focus, assert its closed state and wait for
its dialog to disappear before reusing the trigger. Click an already-focused
search input to reopen it, then assert the expanded/open state and scope actions
to that dialog. A second `focus()` emits no focus event, and `findByRole` can
resolve content that detaches during exit. Keep callback and focus assertions;
do not hide the race with sleeps or disabled animations.

## Isolate native automation

Run native drivers serially. Do not rebuild a binary used by another agent or
development session. For an isolated instrumented build on macOS:

```sh
CARGO_TARGET_DIR="$PWD/.context/native-test/target" npm run desktop:test:build
```

Point an ignored WDIO wrapper at that target's executable in both the service's
`appBinaryPath` and capability's `application`. Use absolute spec paths and an
unused driver port. If copying the executable, keep it beside its required helper
resources. Verify the listening PID and executable before activation or shutdown.
Keep copied artifacts, receipts and screenshots under `.context/`.

Instrumented native and production frontend builds share `dist`. Keep builds and
drivers sequential; after an instrumented build, restore ordinary frontend output
with `npm run build`, then run `npm run release:check`. Default preflight must
exclude test routes, WebDriver dependencies and experimental owned features.
Never use `--all-features` for a release.

The default WDIO suite gives each spec a new native process and generated data
tree. Catalog activation uses its separate three-launch harness and retained
receipts; never manufacture a receipt to skip failed preparation. Format probes
use their own configuration and generated/pinned sources. Fixture cleanup must
prove ownership of the exact directory and preserve failed-session evidence.

## Native fixture preconditions

The instrumented `desktop-test` window and webview document both use
`[Testing] Stillharbour`. WDIO compares these titles to identify the active
window. Normal `desktop:dev` and production builds keep `Stillharbour`.

- Exercise the reset review with
  `npm run desktop:test -- --spec tests/desktop/settings-reset.e2e.mjs`.
  The isolated app cancels the review and rejects an incorrect phrase.
  Run `cargo test --locked -p stillharbour-core --lib -- reset_app_data catalog_quiescence cache_cleanup`
  for the destructive portion on generated storage. Use a disposable OS
  profile with its own WebView data for any manual confirmation and relaunch
  test. Never confirm a reset against a personal or shared development catalog.
- In the gallery, **Clear selection** empties the batch but leaves thumbnails
  in selection mode. Use **Done selecting** before checking an **Open** action.
  Start timeline wheel tests with an empty search and a scrollable viewport so
  a failed search assertion cannot leave the next test on one photo.
- Wait for the welcome screen’s folder button to be enabled before installing
  a folder-picker mock for `foundation_request`. Startup uses that same
  command to read settings.
- Use one fixture selector per `test_library_fixture` request. The media
  preview spec sets `media: true` for the two clips and tagged JPEG.
- Before releasing either generated import comparison root, wait for thumbnail
  jobs to settle. Retry only a typed busy refusal within the fixture deadline.
  A cache conflict or other maintenance failure must still fail the check.
- For Duplicates and Integrity, wait for **Scan details** inside **Scan results**
  before checking the report navigation. The native job can finish while the
  utility still shows progress and the section positions are changing.
- Run `npm run desktop:test -- --spec tests/desktop/setup-queue.e2e.mjs --spec tests/desktop/utilities-scans.e2e.mjs`
  to check the first-run handoff and the Devices shortcut. The queue case
  seeds only the local service requests for a generated catalog. It imports
  generated portraits, checks both read-only scans and reloads the WebView.
  Wizard submission and hostname validation are covered in App component tests.
- The [People spec](../tests/desktop/people.e2e.mjs) uses `people: true`
  for a generated solo portrait, a second photo with that person and
  another face, and one AVI. Both images are drawings made with ellipses.
  Verify the single-folder summary, saved scan scope and images captured
  at setup, in Activity, during grouping and at review under `.context/screenshots/`.
  After the isolated test build, run
  `npm run desktop:test -- --spec tests/desktop/people.e2e.mjs`.
  Keep the fixture separate from real libraries. The matcher runs in the
  WebView worker with the bundled weights. Keep the worker-only face-api
  dependency in [Vite's initial optimization list](../vite.config.ts).
  With an isolated cold Vite cache, start the matcher once and check that
  Vite sends no full reload. Use the Activity admission checks below.
  The fixture blocks the second worker image and checks Activity from
  Photos before reloading the WebView. It verifies explicit resume and
  completion in Activity inside the same native process. A development
  rebuild can restart the entire native process and clear its memory.
  Reopen People, check that Scan changes skips both generated photos, then
  rescan all. Clear results and scan the pair to verify reviewed names
  independently of matching and recovery. Run the per-photo cache tests with
  `cargo test --locked -p stillharbour-core --lib people_results_survive_reopen`.
  Run `npx vitest run src/components/People`
  for backend fallback, multi-example grouping and cache recovery. Check
  the displayed WebGL or CPU backend on the generated portraits. To exercise
  fallback in an isolated test worker, deny WebGL contexts at startup and,
  separately, use `WEBGL_lose_context` between photos and during a draw. Verify
  that the current photo completes once and subsequent photos use CPU.
  Confirm the label in both Activity and People. A WebView can ignore a
  browser launch flag. Keep any injected context denial in an isolated test
  copy of the worker and restore the production build after testing.
  Do not infer hardware availability or whole-library throughput from the
  backend label or a synthetic inference benchmark.

- For [Activity scheduling](decisions/ADR-0112-activity-queue.md), run
  `cargo test --locked -p stillharbour-core --features fixture-probes --lib -- library::activity library::service library::inspection_jobs`,
  `cargo test --locked -p stillharbour --bin stillharbour -- people_scan::`
  and `npx vitest run src/components/ActivityDrawer src/components/People src/components/App/App.test.tsx src/components/PreparationBanner src/components/InspectionScreen`.
  The desktop library-maintenance fixture checks ordering and handoff.

- Exercise schema 21 and both version 20 layouts with `cargo test --locked -p stillharbour-core --lib -- catalog:: library::catalog_metadata catalog_restore library::metadata_export both_v20_catalogs`.
  Use disposable catalogs. Migration retains an independent copy before
  changing the schema. Older builds reject the upgraded catalog.
  Review the [desktop schema expectation](../tests/desktop/catalog-schema.mjs)
  with each migration. The Foundation, Map and metadata export tests check
  the fresh catalog, operation journal and exported catalog against it.

- For issue filters and the compact display menu, build with
  `npm run desktop:test:build`, then run
  `npm run desktop:test -- --spec tests/desktop/metadata-issues.e2e.mjs --spec tests/desktop/display-menu.e2e.mjs --spec tests/desktop/utilities-scans.e2e.mjs`.
  Use the generated fixtures only. Include the media worker, geography and
  catalog tests above for changes to observations or corrections. Rebuild
  production assets with `npm run build` and run `npm run release:check`.
- The Activity spec (`jobs-page.e2e.mjs`) requests `jobIssues: true` from `test_library_fixture`.
  Its extra generated file exceeds the shared metadata input limit by one
  byte. Platform readers can accept the malformed samples in the default
  fixture, so those samples alone cannot guarantee a retryable scan issue.
- In library maintenance, open Settings before registering the comparison
  library. Otherwise visible tiles in Photos can add preview sizes after the
  initial job finishes and change the retained cache count during review.
- In viewer controls, wait for the generated jobs and gallery to agree, then
  filter to one named photo. Check that same tile after resizing and rotating.
  The virtualized gallery can unmount an arbitrary first-loaded tile.
- In Structure Formatter, wait for the selected radio to receive focus in a
  rendered group before sending an arrow key. Focus can remain on the
  custom folder input after editing its value. Check the resulting
  selection and saved rule after keyboard activation. Keep the responsive
  sizing container on the form so WebView2 can lay out the entire fieldset.
- After resizing the window, wait for the sidebar to reach the intended
  width before measuring the welcome section for notification tests.
- Format Windows path labels with `folderDisplayPath` from
  `src/utils/folder-display-path.ts`. Use it at the point of presentation,
  including for tooltip text, accessible names and display-only folder
  navigation. Keep raw values for identity comparisons and native requests.
- Define the shared light and dark values in `src/theme/colors.ts` and use
  their roles from `src/theme/semantic-tokens.ts`. Register component-owned
  recipes in `src/theme/index.ts`. Menus and dialogs inherit document tokens
  in portals. Use borders and fills for separation and leave shadows off.
  Check focus, selection, radio and checkbox states in both appearances.
  Run the desktop `appearance` and `control-consistency` specs for shared
  changes and include affected views such as `viewer-controls` and `map`.
- Utility scan tests start from inline settings, then open Scan settings
  for a saved Storage report. To check focus transfer from Scan settings and
  Results, focus the trigger and call its DOM `click()` in the embedded driver.
  Its pointer simulation can return focus to the button after activation.
  In a browser, check both pointer clicks and Enter. Verify that the focused
  section clears the fixed header and that `aria-current` follows scrolling.
  At 660×560, check the report container width as well as the document width
  so a nested horizontal scrollbar cannot hide clipped evidence.
- Wait for the actual Storage and catalog controls to match `:enabled`.
  Their enclosing fieldsets can remain disabled while saved inspections
  load or the organizer refreshes after a successful native write. Keep
  the native result and source-preservation assertions after each action.
- Embedded select-option clicks do not reliably change controlled selects. Use
  the established DOM value/change helper and assert the resulting selected value.
- Generated managed destinations must finish discovery and the exact root's
  `thumbnail:initial:<rootId>` job before building a preview. The readiness helper
  also requires online/prepared roots and no active scan/thumbnail work. Keep
  stale-preview, identity, overlap and neighbor/source checks; do not force-enable
  the chooser or loop through approvals to hide invalidation.
- Move hover and keyboard focus away from thumbnails before checking resting
  opacity. The pinned embedded driver's `pointerMove` dispatches DOM events and
  does not move the OS cursor. On Windows the page-chrome fixture uses Tauri's
  native cursor API with logical window coordinates and deliberately asserts
  hover before leaving. Non-Windows hosts retain the embedded-driver setup;
  macOS cursor warping alone does not deliver a mouse-moved event to WKWebView.
  Wait for generated preparation to settle before measuring stable tiles. The
  page-chrome readiness helper accepts `completed` or `partial` for both discovery
  and the exact root's initial-thumbnail job: intentionally invalid media can make
  both jobs partial on Windows. Require an online, prepared root and no unfinished
  or failed jobs. The WebView can lag behind native status. For this single-page
  fixture, also wait for the banner to disappear and the feed count to match
  the root's file count. This UI fixture rule grants no integrity or mutation authority
  and does not relax the stricter managed-destination checks above. Setup writes
  a path-free root/job receipt even when its readiness wait times out.
  Cursor movement is permitted only by `tauri.test.conf.json` instrumentation;
  production capabilities are unchanged. Keep exact visible/resting states and
  menu/hit geometry; do not disable animation or accept partial opacity to pass
  a test. CI retains page-chrome selection and menu-position receipts/screenshots.
- A hidden/unfocused WKWebView can suspend floating-menu positioning and physical
  focus styles. Record `document.hidden`, `document.hasFocus()` and actual DOM
  focus separately. DOM activation is not proof of physical keyboard/pointer input.
- Use the existing focus-first/DOM scroll setup where the pinned embedded driver
  reverses click/focus ordering or stalls wheel/animation-frame scrolling. Do not
  weaken viewport containment or preservation assertions.

## Documentation changes

Keep current guidance in the pages indexed by [docs/README.md](README.md). Describe
implemented behavior and distinguish nondefault experimental features from enabled
capabilities. Keep unresolved safety/release gates in [Release status](RELEASE_STATUS.md).

Append a concise dated record to [IMPLEMENTATION_LOG.md](IMPLEMENTATION_LOG.md)
with the request, scope, decisions, actual checks, limitations and next gate.
Architecture changes receive an ADR under `docs/decisions/`; existing numbered
records are preserved in the changelog and must not be reused.

Superseded plans, prompts, task lists and long dated evidence belong in
`docs/changelog/`. Preserve their limitations and distinguish them from current
instructions. Update incoming/outgoing links when moving a page. The archive is
excluded from automatic formatting so historical text does not receive unrelated
rewrites. Archiving does not waive an acceptance obligation.

## Optional editor setup

`.vscode/` contains extension recommendations, formatting settings and the owner's
optional MCP definitions. These are editor configuration, separate from the pinned
application toolchain. Availability and authentication depend on the editor;
checking in an entry does not start or connect a server.

## Desktop sharing

The normal app can review generated photos with no network configuration.
For a private-network test, provision a dedicated HTTPS origin on a trusted
desktop. Use a hostname and port saved in Settings → Hostname, with local
DNS and a certificate trusted by recipients. Keep public forwarding off.
Choose a separate **Local proxy port** (1024–65535). The default is 47831,
including previously saved addresses. This example uses 8132. Forward GET
requests under `/s/` and POST only to `/s/upload` unchanged to
`http://127.0.0.1:8132` over HTTP/1.1. Use the selected port in each upstream
rule below. Keep the path prefix. Set an 8 MiB
body limit and preserve Content-Length for uploads. Preserve
Host including any nonstandard port, Origin, Authorization, X-Gallery-Id
and X-Gallery-Code.
Keep each `/s/<gallery-id>` path intact. Disable
caching, header logging, redirects and content rewriting. Restrict clients
to the private network, rate-limit traffic and isolate this origin from
other sites and service workers. Do not expose the local port directly.

In a dedicated, access-restricted HTTPS site, route gallery requests before
any fallback to the main app. This example uses Caddy’s
[reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
inside the existing private site configuration. If you want browser login,
include the two owner rules below. The proxy must replace X-Forwarded-Proto
with `https` for requests terminating over TLS. Preserve the original Host,
Origin when present, Content-Length and Authorization. Allow POST only to
the two owner session routes and the existing guest upload route. Never log
request bodies or authorization headers. Keep the bare root and all
`/online/*` routes isolated from other applications and service workers.

```caddyfile
@ownerPage {
    method GET
    path / /online/*
}
@ownerLogin {
    method POST
    path /online/login /online/logout
}
handle @ownerPage {
    reverse_proxy 127.0.0.1:8132
}
handle @ownerLogin {
    request_body {
        max_size 128
    }
    reverse_proxy 127.0.0.1:8132
}
@gallery {
    method GET
    path /s /s/*
}
@contribute {
    method POST
    path /s/upload
}
handle @gallery {
    reverse_proxy 127.0.0.1:8132
}
handle @contribute {
    request_body {
        max_size 8388608
    }
    reverse_proxy 127.0.0.1:8132
}
handle {
    respond 404
}
```

Save the public hostname and port in **Settings → Hostname**. The native
adapter validates that origin during review and publication, and again
when enabling network login. No environment variable or restart is needed.
For **HTTPS (443)** the resulting origin is
`https://photos.example`. Explicit `:443` also produces a portless origin.
For **Custom port**, include the configured port, e.g. `https://photos.example:8443`.
An HTTP address on port 80 can be saved in Settings but cannot publish
galleries or enable network login. The origin names the external site.
The listener uses the local port on publication or enablement. Keep this port
out of the external origin. Never use the Vite development server as the
production proxy. Change ports after browser access is off, all links end
and the previous listener closes. If the port is busy, free it and retry
the review or select a new port and reconfigure the proxy. Use a dedicated
test catalog. **Create link** and **Enable web server** are independent.
To check browser login, open **Settings → Web server**, set the login
password, turn the server on, choose **Copy local URL** and open the
address in a separate browser on this computer. A direct connection to `http://127.0.0.1:47831/`
at the default port needs no proxy or hostname. If the connection is refused,
check the switch and active port. Login starts off after each launch.
For other devices, use **Copy login URL** through the private HTTPS proxy.
Check sign-in, viewing, expiry, password change and shutdown. Saving the
address does not prove proxy readiness. With an active generated link, GET `/s/ready` through
the HTTPS origin must return 204 without a token. An HTML response means a
frontend fallback intercepted the request. The browser entry never mounts
the catalog for shared URLs. Keep the development server private and never
publish it as the gallery. Verify with generated media in a separate browser.
Turn off the server, revoke links and disable the proxy when finished. See
[trust boundaries](decisions/ADR-0110-desktop-sharing.md).

Focused checks include `cargo test --locked -p stillharbour -p stillharbour-core --lib --bins sharing`,
`node --test scripts/tests/sharing-gallery.test.mjs scripts/tests/online-login.test.mjs`,
`npx vitest run src/guest.test.tsx src/components/WebServerSettings src/components/MobileSetup src/components/App/App.test.tsx src/components/ShareDialog src/components/SharedPage src/components/PhotoViewer`
and the isolated Albums harness above. To exercise the loopback publisher
with generated photos, set `STILLHARBOUR_TEST_SHARING=1` only for
`npm run desktop:test:albums`. The fixture supplies `https://photos.invalid:8443`
as typed request data and checks both direct and proxied sign-in.
Use an unoccupied loopback port 47831 without an attached proxy. This test
checks browser login, cached JPEGs and password rotation while a guest
gallery is live. It verifies the guest passcode, manifest and revocation, then
opens Shared, reviews an album, extends a selection, checks the same guest
address and deletes that share while the album stays active.
It never resolves the placeholder name. Check `sharingLoopbackChecked` in
the generated Albums receipt. Do not set this test value for normal use.

## Mobile HTTPS development probe

This B2b harness is compiled only for Rust tests on Windows and macOS.
Run it against generated data only. Do not point a personal photo client
at it. Its account and staging directory are disposable. It cannot serve
an Immich library or protect a phone.

The ordinary test filter exercises isolated HTTP, loopback HTTPS with a
client-local trust root and private address policy. The second command
exercises an isolated generated OS credential and removes its own entry.

```sh
cargo test --locked -p stillharbour-core --lib -- backup::mobile_receipt jobs::paced_io contract::tests
cargo test --locked -p stillharbour-core --lib generated_device_credential_round_trip -- --ignored
```

For a separately provisioned development LAN, set these process-local
values. The wizard never starts the harness or supplies its settings.

| Setting          | Required value                                                            |
| ---------------- | ------------------------------------------------------------------------- |
| SH_MOBILE_OPT_IN | generated-only                                                            |
| SH_MOBILE_ORIGIN | HTTPS origin with a fully qualified DNS name and explicit port 1024–65535 |
| SH_MOBILE_LOCAL  | One selected RFC 1918 IPv4 address assigned to the computer               |
| SH_MOBILE_PEER   | One different private IPv4 address for the generated client               |
| SH_MOBILE_CHAIN  | Path to a public PEM chain, leaf first, for the selected name             |

Use a dedicated test certificate with a chain already trusted by the host
and test client. Configure local DNS to return only the selected IPv4 address.
Keep firewall rules and port forwarding unchanged. DuckDNS and No-IP names
are optional. Do not pass provider credentials, real Immich accounts or
personal keys. Never bypass certificate validation.

Run the following command with standard input connected directly to an
approved secret manager's pipe. Supply two newline-terminated ASCII values,
each 32–2048 bytes. First supply the test certificate's Base64 PKCS#8 DER
key, then a distinct random password for the generated account
`phone@example.invalid`. Do not place secrets in arguments, shell history,
environment variables, fixtures, local preferences or logs. Interactive
terminal input is rejected. The harness enrols two separate OS credential
references scoped to the generated device and endpoint.

```sh
cargo test --locked -p stillharbour-core --lib development_lan_receiver -- --ignored --nocapture --test-threads=1
```

Send only the generated request described by the
[HTTP fixture](../crates/core/src/backup/mobile_receipt/receiver/immich.rs).
The probe accepts one HTTP/1.1 request per TLS connection. Stop with Ctrl+C
or allow the five-minute or 128-connection limit to close the listener.
A timeout or process exit is not a successful transfer. Verify the client
response, server shutdown and credential cleanup separately. Abnormal
termination can leave OS records behind. Do not bulk-delete credentials.
Record missing provisioning or device access as untested.
