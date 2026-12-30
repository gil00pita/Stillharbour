# Verify the implemented application

This page maps current behavior to its existing verification entry points. It is
not a record of fresh test execution. Run the checks appropriate to a change and
record actual outcomes in [IMPLEMENTATION_LOG.md](IMPLEMENTATION_LOG.md).

## Behavior and test entry points

| Area                                | Preserve and verify                                                                                                                                   | Existing entry points                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library registration                | Native identities, nonoverlap, filter validation, source preservation, preparation and explicit job controls                                          | [Foundation native suite](../tests/desktop/foundation.e2e.mjs), [core library](../crates/core/src/library)                                                                                              |
| Browsing and dates                  | Bounded feeds, 6 px virtual/rendered gutters, anchor restoration, chronology, offline states and image-free Text list                                 | [AssetBrowser](../src/components/AssetBrowser/AssetBrowser.test.tsx), [timeline native suite](../tests/desktop/timeline-navigation.e2e.mjs), Foundation                                                 |
| Appearance and controls             | System default/saved appearance, portal surfaces, shared sizing, embedded amount/unit selectors, visible icons and both window widths                 | [Appearance](../tests/desktop/appearance.e2e.mjs), [controls](../tests/desktop/control-consistency.e2e.mjs), [file sizes](../tests/desktop/file-size-fields.e2e.mjs)                                    |
| Display and filters                 | Live photo filters, display drafts, focus return, whole-query selection and compact slider access                                                     | [Display panel](../src/components/DisplayPanel/DisplayPanel.test.tsx), [display native suite](../tests/desktop/display-menu.e2e.mjs), [FilterPanel](../src/components/FilterPanel/FilterPanel.test.tsx) |
| Selection and favourites            | Exact rest/reveal states, keyboard reachability, confirmed catalog saves, errors, busy guards, aligned nonoverlapping controls and no original writes | [AssetTile](../src/components/AssetTile/AssetTile.test.tsx), [page chrome](../tests/desktop/page-chrome.e2e.mjs), [appearance](../tests/desktop/appearance.e2e.mjs)                                     |
| Albums and tags                     | Empty/explicit picker mode, atomic creation, persistent catalog membership, duplicate-name errors and retained pending saves                          | [AlbumEditor](../src/components/AlbumEditor/AlbumEditor.test.tsx), [Albums native suite](../tests/desktop/albums.e2e.mjs)                                                                               |
| Viewer                              | Guarded original/preview routes, image limits, bounded retry, themed light/dark controls, minimap pan, filtered navigation and return focus/scroll    | [PhotoViewer](../src/components/PhotoViewer/PhotoViewer.test.tsx), [viewer controls](../tests/desktop/viewer-controls.e2e.mjs), [format suite](../tests/formats/native.e2e.mjs)                         |
| Map and search                      | Indexed GPS/zero values, bundled places, bounded clusters, explicit photo load/handoff, marker geometry, themed zoom and explicit-only NASA requests  | [MapScreen](../src/components/MapScreen/MapScreen.test.tsx), [map suite](../tests/desktop/map.e2e.mjs), [map handoff](../tests/desktop/map-photos.e2e.mjs)                                              |
| Catalog metadata exports            | Source/sidecar retention, new-output publication, exact selection/version review, conflicts and retained tag history                                  | [Metadata native suite](../tests/desktop/metadata-export.e2e.mjs), [core export adapter](../crates/core/src/library/metadata_export)                                                                    |
| Utilities and Activity              | Actual job IDs/states, bounded results/history, partial/offline coverage, baseline acknowledgement and explicit failed-run retry                      | [InspectionScreen](../src/components/InspectionScreen/InspectionScreen.test.tsx), [utility native suite](../tests/desktop/utilities-scans.e2e.mjs), [Activity](../tests/desktop/jobs-page.e2e.mjs)      |
| Structure and selected-photo plans  | Paged whole-catalog review, inline layout diagrams, metadata/missing-date rules, presets, revalidation, simulation and closed execution gates         | [Structure native suite](../tests/desktop/structure-formatter.e2e.mjs), [OrganizationDestination](../src/components/OrganizationDestination/OrganizationDestination.test.tsx), Foundation               |
| Recovery and experimental workflows | Generated-scope authority, durable records, byte/version/neighbor survival and separate process/transport evidence                                    | [Catalog suite](../wdio.catalog.conf.mjs), [native CI](../.github/workflows/check.yml), [transport CI](../.github/workflows/m4-transports.yml)                                                          |
| Production exclusion                | Empty/missing inventory refusal, default feature graph, reviewed helper resources and no fixture/test server in production                            | [Release policy regressions](../scripts/tests/release-policy.test.mjs), [production preflight](../scripts/release-check.mjs)                                                                            |

## Windows application icon

Run the [native icon test](../src-tauri/src/taskbar_icon.rs) with
`cargo test --locked -p stillharbour --bin stillharbour -- taskbar_icon::`.
On a fresh Windows launch, verify that the main window supplies both small
and large icons. Check the Stillharbour logo in the title bar and on the
taskbar before and after minimizing and restoring the packaged app.

## People

- With generated photos, check WebGL selection, disabled WebGL, initialization
  failure, a shader error and context loss. Verify the current photo completes
  once, later photos stay on CPU, and a failing CPU scan stops with an error.
  Check the backend label in People and Activity. A cache-only scan starts no
  worker and shows no backend. See the [fallback tests](../src/components/People/face-inference.test.tsx).
- In the [grouping tests](../src/components/People/face-groups.test.tsx),
  try a second pose followed by a weaker match. Reject chains, near-duplicate
  evidence, ambiguous extensions and duplicate membership within one photo.
  On a scan with new photos, restore at most three reference photos per group
  and decode a shared reference photo once. Verify that the old single-face
  policy produces no cache hits and that confirmed tags survive a rescan.
- Scan generated portraits and a no-face picture. Close and reopen the catalog.
  Check that saved groups load without a matcher. **Scan changes** should
  reuse all unchanged photos, including the no-face result. Add one photo,
  replace one and rotate one. After file discovery, run detection on exactly
  the affected photos. Exclude missing entries and retry failed previews.
  Check Pause and Resume from People and Activity on the same ticket.
  **Rescan all** repeats detection. **Clear results** preserves reviewed tags.
  Check that no crop or descriptor is stored and no group ID grants a name.
- Upgrade a disposable schema 19 catalog through the verified snapshot path.
  Check retained copies, interrupted upgrades and rejection of modified schema.
- While a file scan owns the [native scanner](../crates/core/src/library/service.rs),
  queue a face scan. Check that no matcher, preview request or checkpoint
  change occurs while waiting. Leave People and finish the file scan and any
  higher-priority previews. Verify one automatic start. Cancelling a queued resume must preserve recovery.
  Release the scanner on completion, error, cancellation and WebView reload.
  A late release must not stop a newer scan.
- In [App tests](../src/components/App/App.test.tsx), check that Activity
  counts the file scan and queued face scan separately. Cancel the face
  scan from Details and verify that the file scan continues. While viewing
  Photos, check the selected folder and live progress against People.
  Verify the latest completed, cancelled or failed face scan moves to
  recent activity and drops out of the badge. In the desktop People test,
  check progress before reload and completion after explicit resume.
- Hide one person in a shared photo, scan again, then restore through Hidden.
  Check that other faces and tags stay visible. Check group selection across
  pages, bottom pagination, duplicate-photo blocking and one confirmation
  for multiple names. A stale merge must roll back every affected row.
- With a cold development cache, the first scan must load the worker without
  a document reload or a reload confirmation. Test an intentional reload
  separately for checkpoint recovery.
- [People tests](../src/components/People/People.test.tsx) cover matching,
  separate faces in a shared photo, paging, video and unavailable previews,
  cancellation, retry, existing names, partial selection and UTF-8 limits.
  Opening the utility alone must never start analysis. Hold the last preview
  and verify the Photos-style progress bar, visible groups and editable
  selection. Save before and after the worker finishes. Later matches must
  stay unselected and available. Cancel with partial results. Merge separate
  groups while preventing duplicate photo IDs. Replace and remove one name
  and check that other people and tags survive, including after a fresh scan.
  Check one folder shows one summary. When another folder appears, check
  the full-width radio rows, counts, offline status, focus and selection on
  first use and after an empty scan. Check compact widths and both themes.
  Selecting a folder alone must not scan. Check Cancel keeps the draft and
  that only Confirm writes the reviewed revisions, even with late arrivals.
  Verify that switching All, Unnamed and Named preserves group numbers and that returning
  from review keeps the selected filter.
- In the [app navigation tests](../src/components/App/App.test.tsx), leave
  People while the worker starts and return after it finds a face. Leave
  again with a draft name and finish the scan on Photos. Verify one worker
  run, the retained draft and an unchecked new match. Check that a superseded
  preview retries on the current queue and closing the catalog stops the
  worker and releases the temporary results.
- [Catalog tests](../crates/core/src/library/catalog_metadata/tests.rs)
  require idempotent additive tags, exact Unicode labels and rejection of a
  whole selection containing a duplicate ID, stale revision or video. Check
  rollback for a missing old tag, replacement with an existing tag and removal.
  Reopen two links on a shared photo. Rotate it, reject stale rotation versions,
  and confirm that correcting or removing one name preserves the other.
  Reject invalid positions, competing names and attempts to move another
  person's label. Retire links on tag removal or source revision changes.
  Migrate exact schema 18 without inventing positions and reject altered layouts.
- In the [photo viewer](../src/components/PhotoViewer/PhotoViewer.test.tsx),
  verify confirmed names appear below their faces on a loaded preview and
  original before opening Info. Check orientation, zoom, nearby faces and
  edges. Hide and restore names without changing tags. Reject late, stale
  or mismatched positions and leave unpositioned tags unlabelled.
- [Photo details](../src/components/Inspector/Inspector.test.tsx) must show
  numbered saved faces on a checked preview only on request. Report preview
  failures and never show a stale image. In People, reverse detection order,
  test ambiguous overlaps and confirm a tag alone cannot identify a face.
- [Desktop fixture](../tests/desktop/people.e2e.mjs) runs the real worker
  on two different generated portraits and skips the video. Confirm the
  scan survives a trip to Photos without a second start. Interrupt the worker
  after one portrait, reload the WebView and resume. Check the same face
  matches across the interruption and completion clears the checkpoint.
  Verify the folder card scopes the scan and both portraits fit side by side in the group
  and review grids at the default window size. Check that face crops stay
  square on Windows and macOS, including after switching from full photos
  back to faces with one photo deselected. Confirm the recurring face
  matches across both pictures, the shared photo is in both
  groups, clearing results and rescanning restores both names,
  full-photo previews load, selection toggles change the count, the
  solo portrait can be renamed, untagged and merged back, the two tag
  albums have two and one photos respectively, and sources are
  unchanged. Open the shared photo in the viewer. Verify Sam on the left
  and Lee on the right before and after opening Info. Show face positions
  and check each name sits below its numbered face, both at fit and after
  zooming in.
  In both appearances, check the naming panel beside the grid
  at 1180×780 and above it at 660×560. Check cancelling, leaving the page,
  keyboard selection and unavailable previews manually.
- [Native checkpoint tests](../src-tauri/src/people_scan.rs) check sequential
  updates, bounded input, rejection without losing earlier detections and
  explicit discard. Reject a changed page prefix. A WebView recovery test
  does not establish recovery after native process exit.
  Generated artwork tests the integration. It does not establish
  recognition accuracy across people, ages, poses or lighting conditions.

## Desktop sharing

- [Dialog cases](../src/components/ShareDialog/ShareDialog.test.tsx) cover
  cancel, repeat warning, per-catalog opt-out on Continue, reset, preview
  failure, missing or mismatched origin, publication and revocation.
  Publish two galleries. Verify distinct paths, the complete address in Copy
  link and Share gallery link, no password in either action and denial for a
  mismatched gallery ID. An incomplete address must request no private data.
- [Native albums](../tests/desktop/albums.e2e.mjs) must keep the same dialog
  open from Continue through both generated album previews, remember the
  warning opt-out on reopening, cancel before
  publication and retain source verification. In the [opt-in loopback run](DEVELOPMENT.md#desktop-sharing),
  prepare a single photo, publish two selected previews behind a passcode,
  retrieve only authorized bytes, revoke and confirm access stops.
  Check viewer Share link alongside the existing system Share action.
- [Catalog tests](../crates/core/src/library/catalog_metadata/tests.rs) must
  refuse offline, mixed, stale, duplicate and count-mismatched scopes.
  [HTTP tests](../src-tauri/src/sharing/server.rs) cover authorization,
  wrong host, invalid image index, passcode, expiry, revocation and loopback shutdown.
  [Browser tests](../scripts/tests/sharing-gallery.test.mjs) cover credential
  placement, text rendering, navigation, expiry messages and an interrupted gallery.
  Verify both native and SPA fallback URLs never request desktop IPC. Require
  a valid password before revealing the title or any pixels. Test custom date
  bounds, individual download authorization and opt-in same-origin uploads.
  Reject bad credentials, oversized bodies, mismatched content, invalid images
  and revoked uploads. Check that received copies remain private, can be
  discarded, and never modify the reviewed gallery or catalog.
- Publish a photo, selection and album. Verify **Shared** shows separate
  entries with the reviewed names, counts, permissions and expiry. Edit the
  album and verify **Review photos** still shows the original snapshot. Keep
  private names and thumbnails out of the guest manifest. Check loading,
  retry, empty and failed change states.
- Share a photo from the viewer header. Verify right-click offers no image
  address menu, the result shows only the link (and generated passcode), and
  the link opens. Publish with a number of hours and days; reject zero,
  fractional and over-one-year values. Extend by added time and by date.
- Verify **Shared** reads **Not accessed yet**, then counts each opening and
  reload after **Refresh**. Wrong passwords, image requests and the open page's
  periodic checks must not change the count.
- Extend one link and verify its existing address and credentials still work,
  the open gallery updates its deadline and permissions are unchanged. Reject
  shorter, equal, stale, expired, deleted and out-of-range requests. Cancel
  deletion, then confirm it. Check new guest requests fail, other shares
  still work and originals, album membership and received photos are intact.
- Quit and reopen. Verify **Shared** keeps each entry, thumbnails and count as
  **Link ended** with no address or extension, and the old address fails.
  Remove a record. Restore a catalog or reset app data and verify the list is
  empty. Inspect the saved files for absence of link secrets and passwords.
- Before wider exposure verify real HTTPS and browser access on a private
  network, host replacement, certificate failures, restart and revocation on
  both platforms. Use only disposable generated images.

## Scope of a pass

- Run the [installer workflow tests](../scripts/tests/installers-workflow.test.mjs)
  with `npm run test:release`. On a numeric version tag, verify the Windows
  x64 setup executable and Apple Silicon disk image download separately.
  On disposable machines, compare each installed app's displayed version
  with the tag minus `v`. A workflow check or worker smoke test alone cannot
  establish installation, signing or upgrade acceptance.
- In [Photos import](../src/components/PhotoImport/PhotoImport.test.tsx), verify
  all four choices, focus return, picker cancellation and retry. A canceled or
  invalid link cannot launch a browser. Verify HTTPS normalization, refusal of
  credentials, unsafe schemes and ambiguous targets in the
  [native handler](../src-tauri/src/import_link.rs). A browser launch alone
  cannot add a library. Verify the read-only review overrides Managed defaults,
  and ordinary photo import requires an initialized library. On Windows
  and macOS, the native [utility lifecycle](../tests/desktop/utilities-scans.e2e.mjs)
  saves a referenced root while retaining read-only inspections. Check the
  [Photos toolbar](../tests/desktop/photo-toolbar.mjs) after the scan for
  Filter next to search, then Display options, Select and Import at far right.
  Verify the compact display menu fits at both window sizes, retains keyboard
  focus on dismissal and changes layout only on Apply.
- In [Settings](../src/components/SettingsScreen/SettingsScreen.test.tsx),
  choose a destination without saving and refresh catalog status 24 times.
  Verify one Import destination form and one Danger zone remain. The same
  control retains the choice without saving. Open the reset review and
  switch catalogs. Verify the review closes and the new catalog shows
  its own destination preference.
- In the [reset review](../tests/desktop/settings-reset.e2e.mjs), verify
  the exclusions, exact phrase, keyboard cancellation and unchanged catalog
  after native rejection. Check busy and stale reviews. With disposable
  [catalog fixtures](../crates/core/src/catalog_restore/activation/library_home.rs)
  verify linked and local resets, pending operation refusal, private file
  replacement and hard link refusal, clean reopen, retained catalog identity
  and unchanged originals and unknown files. Verify cache cleanup failures.
  In a disposable OS profile, also check native cancel, native confirmation,
  cleared settings, quit and relaunch to setup on both platforms. Simulate
  a late failure and require a partial cleanup warning.
- Use the [generated metadata review](../tests/desktop/metadata-issues.e2e.mjs)
  to open an issue result with Info visible. Scroll and switch photos. Save a
  correction and tags on the second photo. Check that it leaves the list,
  the first photo and query remain, and the fixture still verifies.
- Exercise [catalog corrections](../crates/core/src/library/catalog_metadata/corrections.rs)
  with missing, unreadable, incomplete and invalid observations. A fallback
  file date must not satisfy capture time. Zero coordinates are valid. Combine
  an issue with filename, extension, date, folder and camera. Correct and
  clear values, check map and search, and reject mismatched versions, invalid
  dates and unpaired coordinates. A failed album change rolls back the tags
  too. Migrate schema 19 and both known schema 20 layouts to 21. Verify
  the pre-migration copy, corrections, history and saved matches. Reject
  modified schema definitions before migration.
- For [Canon CR2](../crates/core/src/media/cr2.rs) check a bounded oriented
  embedded JPEG, truncated strips, wrong offsets and the pinned sample digest.
  Do not treat a valid preview as verification of the RAW payload.
- Use generated directories to check [read-only protection](../crates/core/src/library/metadata_export/tests.rs).
  Refuse output at, below or above a protected root, including one target among
  multiple destinations. Refuse app-data ancestors on registration and relink.
  On Windows and macOS, the [shared overlap test](../crates/core/tests/common/library_overlap.rs)
  checks both directions of overlap and available case aliases before any
  root or job is created. A separate sibling must scan only the original and
  leave both original and cache bytes intact.
  Refuse concurrent registration during export and mode changes under an
  overlapping writer. A successful downgrade clears the preferred destination,
  including after a later upgrade. Reject stale form submissions and
  [saved external copy destinations](../crates/core/src/executor/catalog_journal.rs)
  that became read-only after review. Audit originals and destination-only files.
  Verify that an approved historical snapshot can restore to a separate new
  folder when the original is missing on the same volume. Reject the moved
  original, its descendants, the original parent, an unrelated snapshot and
  a replacement at the old path. Run the generated native snapshot recovery
  cases with the pinned helpers on Windows and macOS.
  After a repository parent becomes read-only, reject repository checks
  and recovery scopes before any helper can create a lock. Changing a legacy
  referenced root to Managed must leave a hidden destination preference unset.
  Keep the existing preservation, crash recovery and native release gates.

- For a pristine catalog verify that ordinary folder registration cannot bypass
  setup. Use [generated library homes](../crates/core/src/catalog_restore/activation/library_home.rs).
  Reject hidden files, non-media, empty subdirectories, changed identities,
  missing layouts and entries added after selection. Leave all entries intact.
  Verify both wizard exits and Enter require a layout. New setup must have no
  Read only switch. Check that the creation command cannot specify a mode,
  Photos starts Managed and Settings offers no permission default. Cancel and Back must
  not submit. Confirm Photos is separate from the hidden database and reopen
  the same ID. An absent or replaced home must stop startup. Check both
  desktop widths, focus and the Services, Hostname and Review steps. Additional
  folders must go through read-only import without another wizard.

- From first run and Settings, choose **Import existing library**. Cancel
  without side effects. Verify a transferred library adds its named Photos
  folder to the local list without activating the source catalog, changing
  existing roots, moving files or starting a scan. Reject missing or malformed
  records, substituted Photos folders, overlaps and repeat registration.
  Embedded paths must never determine the selected location. Check the
  source database and originals are unchanged. Scan only on explicit request.

- Verify four initially off Services switches. Quick creation and failed
  creation queue nothing. Require a hostname for Mobile sync only. Check Back
  retains choices, backup setup now or later and catalog-scoped Activity
  reminders. Confirm no pairing, upload, backup or schedule starts. Dismiss a
  reminder and create a backup profile to clear its setup task.
- With [generated portraits](../tests/desktop/setup-queue.e2e.mjs), check
  queued face and exact duplicate scans wait
  through an empty catalog, offline roots and discovery. Cancel one before
  import. Check each remaining scan starts once after indexing, People retains
  review results, existing checkpoints survive and restart does not replay
  consumed work. Count each face scan once in Activity. On reopening, check
  that People reuses the saved results without starting a new scan. Confirm duplicate results change no files.
- In Settings and first-run setup, switch between DuckDNS, No-IP and Custom.
  Keep the typed hostname and port, clear old DNS results and flag a DuckDNS
  mismatch in place. Reject URLs, credentials, invalid ports and malformed labels.
  Verify HTTPS (443) is the default and HTTP (80) warns about missing encryption.
  Neither shows a port suffix. Check the preview, wizard review, saved address
  after reload and Devices. Keep `:8443` for previously configured custom HTTPS.
  Switch away and back while editing a custom port. Accept 80, 443 and
  1024–65535, including typing 8080 without losing focus at 80.
  Save a hostname without an environment variable and create a guest link
  without restarting. Reject HTTP and any origin changed since draft review.
  Open a single-photo link in a browser. Check a rewritten path with the
  original fragment, a missing fragment, and a proxy serving HTML at
  `/s/ready`. Never send credentials to a fallback. Visiting the desktop
  frontend in a browser must show routing help without loading the catalog.
  Check default HTTPS proxy origins with and without `:443` produce links without
  a port. Reject mismatched hosts, ports and origins, including HTTPS on 80.
- In Settings and the wizard, select HTTPS (443), enter a local proxy port
  of 8132, switch providers, review, save and reopen. Check the external URL
  has no port and the target is `http://127.0.0.1:8132`. Try a custom external
  port and verify independence. Reject local ports outside 1024–65535 in both
  the UI and native command. Older settings and omitted IPC ports use 47831.
  With browser login off, check the listener starts only on publication. Use an occupied loopback
  port to check failure and retry. With an active gallery, reject changing
  ports for a new link and keep the first gallery reachable. Reject a stale
  connection from a different listener. With browser login off, revoke the
  last link and check closure.
- Open Settings → Web server. Check keyboard labels, masked password fields,
  mismatch and length errors, status retry and the disabled switch with
  unsaved address changes or no password. Saving credentials must not start
  the server. With no address or a saved HTTP address, enable local access
  only. Verify the copied local URL signs in directly on the selected port
  (default 47831). Reject the wrong port, cross-origin POSTs and forwarded
  local HTTP. Refuse a busy port without showing
  an active switch. Enable on the saved port, verify address locking and
  copy both the local URL and the portless HTTPS URL on 443. Test a
  nonstandard HTTPS port separately.
- On a generated catalog, sign in at the HTTPS root. Reject a foreign Host,
  missing or foreign POST Origin, absent or insecure forwarded protocol,
  oversized body, guest token and repeated bad passwords. Check bounded
  pagination, unavailable images, re-encoded JPEGs, no paths or metadata,
  keyboard preview and sign-out. Compare the header, Photos title, grid spacing
  and light/dark palette with the desktop Photos page; verify narrow screens
  retain the same visual hierarchy without horizontal overflow. Check expiry,
  rotation and server shutdown deny the old token, including after re-enabling.
  Discard stale responses.
  Keep a guest gallery active throughout, then revoke it. Check a fresh
  launch has no login password or active web server. Verify original bytes.
  See the [private proxy fixture](DEVELOPMENT.md#desktop-sharing).
- Test provider and DNS handoffs. Cancel native browser and DNS prompts before
  dispatch. Test failed, public, mixed and private answers. Verify Devices
  has no provider or desktop sharing controls. Add hostname and Edit hostname
  must focus Settings → Hostname. Verify sharing revocation and warning reset
  there, catalog isolation and inactive status after saving.
  Forget a saved address after a lookup. Verify the hostname and lookup
  result clear and Forget address is disabled until another address is saved.
  Compare the expanded and collapsed sidebar during a generated comparison,
  backup, completion and failed status refresh. Verify visible 8 px circles
  clear of the icons, matching textual status and
  that inactive profiles do not turn a badge green.
- In [Backup](../src/components/BackupScreen/BackupScreen.test.tsx),
  verify separate Backup, Folder Sync and Devices entries, a passive Overview with offline locations retained,
  ordinary Windows drive paths and a Devices explanation with no pairing action.
  Move focus through tabs
  with arrows and activate with Enter. Only Folder Sync loads comparison
  history. Verify saved comparisons and recovery remain reachable. Backups
  retains setup. Restore distinguishes load failure from no profiles, permits
  review of existing versions and omits new backup and schedule controls.
  A stopped catalog must block every tab.
- Run `cargo test --locked -p stillharbour-core --lib backup::mobile_receipt`
  against the [isolated experiment](../crates/core/src/backup/mobile_receipt.rs).
  Check reopen, lost acknowledgements, invalid ranges, changed scope, staging
  mismatch and transaction abort. A passing database test gives no native
  file publication, process crash, network, phone or restore evidence.
  On Windows and macOS also run the native receiver cases in that module.
  Reject substituted stages, changed grants, destination collisions and
  uncommitted tails. A lost acknowledgement must return one verified UUID.
  Test ping, bulk checks and multipart uploads against [ADR 0107](decisions/ADR-0107-immich-server.md).
  Check same-origin discovery and generated account login, cooldown, token
  rotation, expiry and logout. Force logout after admission and verify that
  the stage remains empty. Reject concurrent uploads, oversized preflight
  bodies and multiple authorization headers.
  Reject missing credentials, revoked sessions, malformed or repeated parts,
  oversized data, checksum mismatch and unsupported companions before publication.
  Record actual client, OS, permission, background and restore coverage separately.

- In the [Photos toolbar](../src/components/LibraryHeader/LibraryHeader.test.tsx),
  verify the funnel opens Filter and the button announces the active count.
  Check the formatted total beside Photos against the applied search and
  filters, including zero. Omit the count on an initial query failure and
  keep it out of the filter panel. With Filters open, verify the total and
  visible thumbnails update together. Coalesce rapid typing and slider edits.
  After the initial page loads, type `j`, `jp` and `jpg` in quick succession.
  Wait for the page request and verify one filter change and one query for
  `jpg`, with the panel still open.
  In the [Filters sidebar](../src/components/FilterSidebar/FilterSidebar.test.tsx),
  verify the X and Escape keep valid changes. Check that photo filters omit
  Apply, Library availability and Select all results. Keep the separate
  Storage Explorer draft and its Apply button.

- In [photo filters](../src/components/FilterPanel/FilterPanel.test.tsx),
  check the Library and Sort radio card lists with clicks and arrow keys.
  Verify library counts, saved selections, folder clearing on library change,
  all five sort options and reset. Both lists must remain visible after a
  selection. Keep the separate Text list sort dropdown.

- Open both dates by clicking their inputs. Check month and year navigation at
  compact widths. Down Arrow opens the calendar and Escape returns to the
  field without closing Filters. Check typed edits, invalid dates, reversed
  ranges, individual removal and reset. An incomplete or invalid date must
  preserve the last valid range while other filters continue to update.

- At desktop and minimum window sizes, open Filters with several active
  filters. Check that chips wrap and scroll beside Reset filters in the
  footer and disappear when cleared. The track and handles should be visible
  without scrolling. Adding a chip must not move a handle during a drag.
  Drag both handles and adjust each with the keyboard. Check the
  open ends and switch between KB, MB and GB. Verify live changes preserve saved
  byte limits above JavaScript's safe integer range. Select four stars and
  check that the gallery requires four or more. Verify keyboard selection,
  Clear, Reset filters and dismissal after a change.

- In the filter Tag field, type a name with a comma and non-Latin characters.
  Enter or leaving the field should create one chip without submitting.
  Check removal, live typing, dismissal and reset. Confirm a tag-based
  album's chip cannot be removed or replaced.

- Focus Tag and verify up to five suggestions ordered by catalog usage.
  Check [distinct media counts and ties](../crates/core/src/library/catalog_metadata/tests.rs),
  including missing files and ignoring excluded and non-media entries.
  Typing must narrow the suggestions without another tag usage request.
  Check pointer and keyboard selection and manual entry after a lookup
  error. Press Escape as soon as suggestions appear, including before the
  first animation frame. Only the suggestions should close. Keep focus and
  text in Tag. A second Escape should close Filters. Verify that typing
  again after the first Escape still allows keyboard selection.

- Check the three Review flag segments and each filter switch with pointer
  and keyboard. After each change, confirm the active filter appears and the
  next switch preserves it. Verify reset, including a saved rejection filter.
  At minimum window size, changing a segment or switch must keep it in view.
  Keep Similar groups disabled and prevent changes to tag descendants
  in tag-based albums.

- In the [bottom toolbar](../src/components/BatchToolbar/BatchToolbar.test.tsx),
  verify labelled icons and Select all with zero or several photos selected.
  Check the matching count, checked rows, unloaded matches and disabled
  individual actions after confirmation. Check failures and retry. Hide and reopen
  a tag draft, then save and check that the draft clears. Check Catalog with
  no existing collections or categories and with saved entries. Its Export
  shortcut must focus the review area without choosing a folder or writing.
  Inspect all eight Utilities, including People, Backup, Folder Sync and Devices, in both
  appearances at 660×560 and 1180×780. Include first-use Integrity, Storage,
  Folder Sync and Backups setup.
  Switch between presets and Custom without moving the five layout choices
  off their horizontal row. Check inline keeper policy, comparison method and
  budget choices. Custom must stay selected when the current limit matches a preset.
  Check blue actions, tinted folder choices, readable focus and visible
  selections independent of colour. Verify no shadows on folder choices,
  option groups, actions or the template drag preview. Check the light and
  dark palettes with multiple libraries, long paths and unavailable folders.
  Check the illustrated welcome state and a single New album action when
  there are no albums. A search without matches should suggest a new name.
  Switch between Utilities, Photos, Folders, Albums / Tags, Map, Activity and
  Settings. Check the same canvas, sidebar, blue current page and focus
  treatment throughout each appearance. Check setup, selected photo actions,
  the viewer and portalled menus and dialogs for matching rounded controls,
  readable labels and no shadows. Theme changes must preserve the map view
  and keep photo controls legible over both light and dark images.
  Keep baseline acknowledgement, excluded-file guidance, history, recovery
  and independent review requirements reachable.

- With generated Windows drive and UNC paths, check setup, Settings, Utilities,
  job details, copy and export reviews, and restore locations. Show `E:\2011`
  and `\\server\share\Photos` without the extended prefix, including in
  tooltips and accessible names. Check Storage folder navigation when only
  the root or finding carries a prefix. Preserve volume GUIDs, ordinary paths,
  selection IDs and the raw values used for native identity checks.

- Resize through 761, 850 and 851 px with the sidebar expanded and collapsed.
  In Albums / Tags, verify the search frame stays at least 140 px wide and
  Catalog, Saved plans and New album remain individually reachable. Keep the
  header at 64 px. Open a long album name and check both navigation and Add photos.
  Check initial focus on Album name for creation and Search library photos for
  additions. Enter a name, press Enter in search and toggle a thumbnail. Check
  that the picker stays open, reports “1 photo selected” and saves only on
  confirmation. Retry a failed compact preview without covering the message,
  changing the selection or submitting the picker.
  Mix 20:1 panoramas, 1:20 portraits and ordinary photos in a compact gallery.
  Check that selection, favourite and retry controls stay in their own tiles,
  the full images fit, and row widths including gutters stay within the gallery.
  Transfer a map area to Photos at minimum width. Check usable search space,
  separate Return to map and Clear location filter actions, and focus in
  search after clearing the location.
  With Info open at all widths, check that details scroll independently on
  the right and leave usable canvas space. Both bars span the viewer without
  overlapping the canvas. Check both bars against the navigation sidebar
  background in light and dark themes, with readable text and icons.
  Verify 44 px bottom targets, non-overlapping groups,
  visible file facts, percentage presets and the fit control after resizing.
  Open a long filmstrip and check both ends and the current item after resize.

- At 660×560 and 1180×780, check compact counts, years and filmstrip states
  at 12 px or larger. Compare photos with long names and confirm the full
  names are available on hover and each library status stays visible.
  Check that Map separates offline details from Satellite privacy. Read the
  Backup and Folder Sync guidance at both widths. Prose should wrap near 72ch or
  sooner, with paths and evidence tables free to use the remaining width.

- Check that changed checksums do not imply damage, offline findings suggest
  reconnecting and an empty attention filter does not certify unchecked files.
  Distinguish a failed profile load from first use, snapshot inspection from a
  retry and a new restore location from an active catalog. Show restart advice
  only after preparation returns or cannot be confirmed. Verify that Folder Sync
  explains destination-only retention and the independent recovery requirement.
  Check Map guidance for stale results, missing coordinates and NASA disclosure.

- Open custom and tag-derived albums after browsing Map. Change and reset filters,
  including optional fields. Keep membership and exact tag scope. Reverse date
  and byte bounds and check for a visible explanation and no invalid request.
  Change a filter before selecting all, then clear a pending selection or change
  the revision. A stale response must never replace a newer selection.
  At 500 individual photos, verify the warning and swap one photo.
- On Windows, verify that application defaults cannot be submitted and theme
  controls still work. Check the job warning before opening removal review,
  the cache warning with paused work and the absence of a confirmation action
  for mismatched or malformed maintenance previews.

- Reopen an unchanged generated library. Check that the monitor creates no
  discovery job. Add a nested file and edit another without changing its size.
  Only those two files should count toward progress. Verify that a removal
  alone needs no file indexing, a new empty folder appears and offline folders
  retain history. A subsequent manual scan still checks the full filtered set.
- Library status must reconcile ownerless scans and thumbnail jobs across every
  unfinished state, including records beyond the visible history limit. Retain
  counts, issues, inventory and previews; preserve live queue entries, paused
  workers and the discovery-to-thumbnail handoff. Cancellation after completion
  must retain the outcome, while unknown IDs still fail. Exercise these cases in
  [service tests](../crates/core/src/library/service.rs), including coalescing and
  draining queued thumbnail work. The [status hook tests](../src/hooks/use-foundation.test.tsx)
  must resolve polls and concurrent refreshes out of order and verify that old
  results cannot resurrect finished jobs or surface superseded polling errors.

- Check the [development directory](../src-tauri/src/catalog_startup.rs) with
  a temporary local data root. Reopen the same catalog ID without creating
  release data. In an isolated OS account, scan a generated folder in one dev
  worktree, quit and open another. Verify the same photos and previews appear
  without starting another scan. Desktop tests must still use their own fixtures.
- [Startup and navigation](../src/components/App/App.test.tsx) must preserve
  distinct failure messages, show a shared failure once and retry failed
  requests together. Check the Library button's accessible name in the icon
  rail and confirm Activity is unavailable until status loads. Verify the complete
  Structure Formatter label under Settings at compact width. The [notification fixture](../tests/desktop/error-toast.e2e.mjs)
  checks that the picker error clears both the sidebar and the folder button.
  After the sidebar settles at each width, showing the error must leave the
  welcome section in the same position.
- [Empty Photos results](../src/library/emptyLibrary.test.tsx) must preserve
  library and tag filters when clearing search and return focus to the search
  field. Close Filters and verify focus returns to Review filters or, when
  the live results replaced that button, to Filter in the header.
  Offline and pending results must never imply a completed empty library.
  Review scan settings opens the selected library without initiating a scan.
  In [place search](../src/components/PlaceSearch/PlaceSearch.test.tsx), the
  first Escape with suggestions open must leave the typed text intact.
- [Duplicates](../src/components/InspectionScreen/InspectionScreen.test.tsx)
  must show scope, match mode, algorithm, hard-link exclusion and applicable
  property rules without opening a disclosure. Verify keyboard selection and
  ensure changing options starts no scan. Duplicates, Integrity and Storage
  must open without introductions. Check library paths, availability, indexed
  counts, both file scopes and optional scope help. With two libraries, clear
  the selection, verify the blocking reason and select all again without
  starting a scan. Check the sticky action at 660×560 and 1180×780. Verify
  all four Integrity modes are visible together. Keep baseline acknowledgement
  and manual review limits visible when applicable.
  In Duplicates, Integrity and Folder Sync, use **Scan settings** and **Results** to
  move focus both ways without starting a job or clearing a draft. Check the
  current section after keyboard activation and manual scrolling. Verify that
  Integrity and Folder Sync show each file with its labelled evidence at 660×560
  without horizontal scrolling. Check short reports, empty and filtered
  groups, incomplete coverage and history.
  Storage starts with inline measurement settings. In results, check
  **Scan settings**, full-width map before selection and the inspector
  after selection. Backups must focus the new profile name and return focus
  on close. Check that Folder Sync shows the budget before comparison and that
  saving a comparison profile remains optional.
- [Folders](../src/components/FolderExplorer/FolderExplorer.test.tsx) must show
  the filtered library count, clear a search in place and expose paging when
  another page is available. Verify Back still works from the library list.

- Open a [generated schema 18 catalog](../crates/core/src/catalog.rs) with
  more than 25,600 pages through the bound startup path. Verify that the
  upgraded catalog and the retained schema 18 copy both open independently,
  pass integrity checks and keep the same catalog ID and records. Hold an
  exclusive lock in a separate test and verify that the blocked snapshot
  returns a busy error without publishing a partial copy.
- On Windows, keep the [startup selection](../crates/core/src/catalog_restore/activation/tests.rs)
  and activation store open throughout a generated schema 18 upgrade. Verify
  that the snapshot appears beside the live catalog, opens read-only with the
  previous schema and ID, and that the same selection still validates.
- For [catalog startup](../crates/core/src/catalog_restore/activation/tests.rs)
  on macOS, simulate a device renumbering with a disposable catalog. Verify
  the same catalog ID opens using live handles, with unchanged owner marker
  and Keychain generation. Reject a missing record, wrong volume UUID,
  changed path or byte-identical replacement. A blocked selection must show
  the native error and quit without a setup panic or library startup.
- On Windows, run the generated catalog restore tests with multiple test
  threads. Independent activation fixtures take turns using Credential Manager.
  Keep the real child exits, generation checks, stale record rejection and
  byte comparisons inside each scenario.
- Check the [Theme control](../src/components/SettingsScreen/ThemeSettings.test.tsx)
  at the top of Settings. System, Light and Dark form one labelled radio group
  at both window widths. Verify live OS changes in System, fixed overrides,
  switching back to System, and saved choices after reopening. Changing theme
  must leave unsaved defaults intact. Check that headers have no theme button
  and that the desktop keeps its inline script restrictions.
- In the [native import review](../tests/desktop/control-consistency.e2e.mjs),
  verify that Read only stays checked and disabled in both themes. Check the
  dark thumb on checked switches in dark mode and the light thumb on unchecked
  switches in either theme. In light mode, both states use the light thumb.
- Check [shared icons](../src/components/AppIcon/AppIcon.test.tsx) in light
  and dark mode. Verify sidebar and title bar icons, dropdown chevrons,
  selected thumbnails, favourites and viewer controls remain legible. Check
  that buttons retain accessible names and that the Storage inspector shows
  the icon for the selected file's category.
- [Storage overview](../src/components/StorageExplorer/StorageExplorer.test.tsx)
  shows one full-capacity bar per selected drive. Check multi-drive switching,
  folder navigation, file-type filtering, unknown or inconsistent allocation,
  older reports, and stable capacity during paging and simulation. Native
  storage tests must count hard-linked objects once and leave ambiguous
  allocations out of file-type segments, including when aliases disagree on
  logical length but report equal allocation. Check tile text contrast in
  File type, Age and Camera modes in both themes. Check that the results fill the
  available width on wide screens and fit compact windows without overflow.
  A completed Storage scan shows the overview without a completion message
  or update line. Check title bar search and the Filter button at both widths.
  Verify all four radio groups, draft changes, reset, apply, cancel, Escape,
  focus return, active count and unchanged drive totals. Check the Photos
  sidebar still stages filters. Check the selected report's status in Scan settings
  and verify that incomplete scans still show warnings.
  With all files loaded and no warnings, verify the toolbar follows the drive
  bar without a counting accordion or a paragraph about loaded observations.
  Check that the map has no instructional footer and neither Map nor List
  shows the retained folder totals accordion. Open a folder from the map,
  check its file count and size, then return with Parent folder.
  Verify that scan and file times use relative labels, refresh across
  minute boundaries and expose local dates on hover. Missing or invalid file
  times must stay unknown.

- **Gallery previews** must publish a 256 × 192 thumbnail for a generated
  800 × 600 image before a gallery request. The [Windows library tests](../crates/core/tests/windows_library.rs)
  check a full batch of larger cache lookups, reuse on a second job and
  unchanged originals. Check [tile rendering](../src/components/AssetTile/AssetTile.test.tsx)
  for immediate unfiltered display, retention during a larger fetch, fallback
  failures and retry. During scrolling allow only cache lookups. After settling,
  request one tier per photo and poll only outstanding keys. Delay the
  second [preview batch](../src/library/previews.test.tsx) and check that
  the first 64 images can appear. Scroll away and verify that late results
  cannot replace the current viewport. Confirm that the batch records cache
  use, individual image reads make no catalog writes and an evicted entry
  cannot be served even if its file remains. Cache pressure must evict only
  the oldest entries needed to stay within budget.

- In the [photo viewer](../src/components/PhotoViewer/PhotoViewer.test.tsx)
  check slideshow timing and pause, full screen restoration, menu focus,
  selectable local OCR and clearing on navigation. Each successful full screen
  entry shows the Esc hint for three seconds or until exit. Failed entry shows
  no hint. Escape returns to the window with Info still open. Exercise generated previews
  and mocked OS actions only. Check the PNG handoff, print isolation, share
  support, both Set as targets, copy name and path, protected Delete and
  native failures. Verify a current asset, source revision and rotation version
  before decoding. Reject invalid or oversized previews. Check video playback
  still owns its controls. Run the [desktop checks](../tests/desktop/viewer-controls.e2e.mjs)
  on disposable fixtures, verifying thumbnails and originals on return.
- Focus the photo canvas and check for a visible outline of at least 2 px
  when the WebView matches `:focus-visible`. While More options, Open with
  or Zoom is opening, arrow keys must leave the current photo unchanged.
  Escape must dismiss the menu and leave the viewer open, even before focus
  reaches the menu. After exiting full screen and dismissing More options,
  verify that text recognition remains reachable.
- **Rotate left** and **Rotate right** in the bottom toolbar save one 90° turn
  per accepted click. Verify fit, both directions, cached and original display,
  maximum zoom, the minimap, thumbnail layout, navigation and reopening. Check
  unavailable images, pending and failed saves, and the catalog-only notice
  for Managed folders. In [catalog tests](../crates/core/src/library/catalog_metadata/tests.rs)
  reject stale versions and source revisions, retain history on source change
  and check that another photo is unaffected. Verify schema 17 migration with
  a retained snapshot, portable catalog rotation and unchanged original and
  sidecar bytes. File rotation stays disabled for both folder modes.
- **Viewer zoom** must reach the same pixel scale in fewer steps for a smaller
  image in the same viewport. Check sharp pixels at maximum, a cached preview
  replaced by its original, resize at maximum, pan position across steps and
  reset to fit on navigation. Keep at least one zoom step for tiny images.
- **Mouse wheel in photo viewer** defaults to Zoom for new and legacy settings.
  Verify zoom limits, small wheel deltas, modifier keys and horizontal scrolling.
  Discard must restore the saved choice. On macOS check that saving Scroll
  permits native scrolling over zoomed photos and keeps the zoom level unchanged.

- [Structure Formatter](../src/components/StructureFormatter/StructureFormatter.test.tsx)
  opens from Settings with the saved structure or setup choice, falling back
  to **Year → Month** and **Original** for older catalogs. Verify no Utilities
  shortcut. Edits, pending validation, paging and preview work block navigation.
  A failed save retains the draft. Save and reopen, then discard another change
  and verify that the saved rules remain. No originals may change. At both desktop widths all five layout choices must fit inside
  their control. Verify that Path template and saved templates are visible
  without expansion. Check seven distinct date layouts with inline folder
  paths and no separate example panel. Layout types sit beside the pattern
  list at 1180×780 and above it at 660×560. Verify current and proposed paths
  stay together without scrolling sideways at the smaller size. Editing rules must send
  no `organization_template_examples` requests until explicit save. Keep the disabled execution
  reason readable, the whole-catalog scope and the separate selected-photo defaults.
  A custom missing-date folder must be a single valid name. Check that saved
  presets and [native review](../tests/desktop/structure-formatter.e2e.mjs)
  agree on that folder and respect stem case. After editing the folder, focus
  the selected stem case and confirm all five rule groups still occupy space.
  Use the arrow keys to select lowercase and then uppercase. Dated and
  date-independent paths stay unchanged. Reject unsafe names and
  selected-photo plan creation for custom rules. Cancel a simulation, reopen
  the dialog and confirm. After successful revalidation, the dialog must
  close and keyboard focus must move to **Simulation complete**. Check in
  both the component and desktop tests that real execution stays disabled.
  At compact width, wait for the sidebar and four folder levels before
  measuring the wrapped drag. Verify that the drag preview appears and
  the pattern changes only when the pointer is released.

- [Preparation banner](../src/components/PreparationBanner/PreparationBanner.test.tsx)
  checks cover the alert count, pause and stop icons in that order. At zero
  issues the alert must disappear. Verify accessible labels, pending states,
  stable native job IDs and one-row layout at 1180 and 660 pixels. Selecting
  the alert must open only the matching job in Activity, show the Issues filter
  for scans and exclude ordinary skips. Verify thumbnail issues, completion
  during navigation, return focus and a fresh sidebar visit without a filter.
  The [native Activity suite](../tests/desktop/jobs-page.e2e.mjs) checks that both
  the instrumented window and document titles read `[Testing] Stillharbour`.
  Keep the ordinary title `Stillharbour`.

- [Activity component cases](../src/components/ActivityDrawer/ActivityDrawer.test.tsx) verify active/history
  ordering, terminal retries, recovery review and empty and connecting states.
  Check the [thumbnail library menu](../src/components/ThumbnailJobAction/ThumbnailJobAction.test.tsx)
  for the chosen ID, pending guard, unavailable entries and errors.
  Check All, Skipped and Issues on both active and past scans. Verify overlapping
  entries, empty filters, the 200-entry limit, refresh with a selected filter and
  no new request on filter change. Cached thumbnails must not appear as skips.
  In expanded details with issues, verify a single retry for a finished scan or
  thumbnail job and no retry for active work. Confirm the whole-library scope,
  pending guard, preserved filter on failure, separate refresh errors and
  Activity heading focus after a confirmed start. In the Windows and macOS Activity
  fixture, verify that `over-limit.jpg` appears in All and Issues, is absent
  from Skipped and explains the 32 MiB limit. Retry from Issues and require
  another finished scan on the same generated root before testing thumbnail
  generation.
  The [catalog cases](../crates/core/src/library/service.rs) check new and older
  job categories, including unsupported files and hidden-file exclusions.
  For an older generic worker failure, verify the missing reason and retry
  guidance appear without changing the saved record. In the [Windows scan
  tests](../crates/core/tests/windows_library.rs), check that empty, unrecognised,
  truncated and HEIC-header fixtures give distinct reasons before and after
  retry. Verify unchanged bytes and actionable text under Issues. The
  [worker tests](../crates/core/tests/media_process.rs) must preserve success
  data, reject extra arguments and keep raw input and private diagnostics
  out of errors. Distinguish malformed EXIF and keyword fields in generated
  JPEGs. Reject unsupported ICC profiles for previews and over-limit dimensions.
  Keep readable camera fields when the color profile is invalid. Index a
  generated PNG with readable headers and a damaged pixel stream. Require
  correct dimensions and a successful scan, a separate unavailable preview
  with a reason, and unchanged source bytes. Use the [Windows indexing
  probe](DEVELOPMENT.md#windows-indexing-probe) to time first scans with
  thumbnail work held. Check that unknown helper output cannot become user text and
  known access errors identify permissions, storage or connection problems.
  Run the [media preview test](../tests/desktop/media-previews.e2e.mjs) on
  generated H.264 MP4, Motion JPEG AVI and Display P3 JPEG files. Verify the
  39-extension defaults including MOV, M4V, 3GP and 3G2, mixed-case names, film markers, gallery posters,
  codec, duration, frame rate and camera settings. Open the MP4 and verify
  automatic playback. Click the picture to pause and resume playback in the
  direct player, Motion JPEG fallback and embedded AVI player. Check mute,
  seek and full screen do not accidentally toggle playback.
  Pause and seek across a clip with its index beyond
  the first response. Enter and exit full screen from the video controls.
  Escape must restore the viewer without losing position.
  Check that the playback controls remain clear of viewer actions. Keep
  seeking keys local to the player and release the stream on close or
  navigation. Verify unsupported playback retains the available poster, Info
  and retry. Reject stale, offline, replaced and non-video sources, invalid
  ranges and unknown policies. Compare original bytes after the test.
  If the webview cannot play the generated Motion JPEG AVI, verify automatic
  frame advancement, two distinct frames and seeking back to frame zero.
  Reject invalid frame indices, incomplete chunks, stale revisions, images
  and MP4 files on the AVI commands. With the Windows decoder installed,
  verify in-app MPEG-4 AVI frames, pause, mute, seek, replay and cleanup.
  Check that the generated HEVC MP4 thumbnail is upright at 192 × 256
  and that only opening a video creates a player. Without a compatible
  decoder, expect a short playback hint. With LibVLC 3, verify the PQ and
  HLG movies each show a 128 × 96 poster. Verify all seven files are unchanged.
  Run the [Windows worker colour check](../src-tauri/tests/hdr_posters.rs)
  against the generated reference colours and reduced previews. Reject
  conflicting tags, 10-bit SDR, dynamic metadata and invalid samples before
  the HDR decoder is invoked. Verify explicit stream tags fill missing
  container values and that matching MP4 colour tags are accepted.
  In the [poster tests](../crates/core/src/media/video.rs), check a later
  sync sample, rejected invalid offsets and external references, rotation,
  and the bounded single-frame input. Old failures should retry under the
  new policy while previous successful previews stay readable.
  With an available video, verify one support check per session across
  gallery and viewer. Simulate missing VLC, incompatible plug-ins and an
  inconclusive probe. Distinguish them from limited WebView codec support.
  Check the official link requires approval, recheck detects an installation
  and dismissal persists across gallery navigation. Check no notification
  appears for photo-only galleries, offline originals or complete support.
  Reject extra worker arguments. The check must not open a user video.
  Without a decoder, keep retry available. Only **Open with → VLC** may
  start a separate player. Verify a read-only handle, pause on success and
  visible errors on failure. Check audible output separately.
  In the [Windows library cases](../crates/core/tests/windows_library.rs),
  verify generated M4V, 3GP and 3G2 scans, thumbnail readiness, matching
  range bytes and MIME types, and failed playback admission for unreadable
  clips. Confirm stored filters and same-stem export companions survive the
  preset change. Separately run the [FFmpeg fixture probe](DEVELOPMENT.md#ffmpeg-fixture-probe)
  on Windows x64. Check the reported codec and dimensions, real frame pixels,
  bounded reads, unchanged bytes and rejection of truncated and playlist
  input. In a disposable Windows catalog, check HEVC MOV and rotated MP4
  discovery, separate scan and poster failures, cached pixels after reopen,
  and stale revision rejection after replacement. Verify exact quarter turns,
  all five preview sizes, refusal of mirrored and skewed transforms, the
  shared read limit and denied original playback for experimental metadata. Confirm
  ordinary H.264 still follows its existing route.
  Use an explicit MKV and WebM filter. Check H.264 and HEVC in MKV and VP8,
  VP9 and AV1 in WebM, including mixed case and swapped suffixes. Confirm
  the catalog follows the actual document type, keeps the saved filter and
  can recognize a previously skipped file on rescan without changing its ID.
  Reject duplicate, oversized and unknown document headers and H.264
  mislabeled as WebM inside the file. Check 10-bit BT.709 HEVC color bars.
  Check the limited-range BT.2020 PQ and HLG previews against the pinned
  sRGB references, including reduced and full-size pixels. Preserve metadata
  on unsupported combinations. The production graph must reject the probe feature.
  Check generated MTS, M2TS, VOB, MPG, FLV, AVI, MOV, WMV, WebM and MKV
  discovery, exact container and codec labels, thumbnail pixels and source
  bytes. Omit unreliable transport and program stream duration estimates.
  In the ordinary desktop, show AAC in Info for the generated MP4. After
  playback fails, distinguish a reachable original from an offline or
  changed file. Retain the poster, retry action and controls. Hide conversion.
  In the fixture build, require an explicit request, session-only storage,
  unchanged compatible packet payloads, decodable video after seeking and
  a decoded 440 Hz tone for sound fixtures. Reject stale, oversized and
  truncated input, stale policies and wrong cancellation IDs. Exercise
  timeout, excess output, memory pressure, cancellation and copy failure.
  Verify Activity counts and history, stale viewer replies and no failure loop.
  Compare generated 4K frame hashes, time and working set. Require packaged
  playback, audible sound, sustained performance and battery tests on
  both platforms before extending desktop claims.
  Exercise invalid sample offsets, truncated headers,
  unsupported codecs, rotation and large skipped boxes. Check RGB and grayscale
  conversions, alpha preservation, padded EXIF and partial fields. Recheck
  existing scan filters and old cache policy failures on rescan.
  Check the Activity badge against the number of unfinished tasks in one
  render. At zero hide the badge and unfinished-work heading. Empty history
  shows No recent activity. Check Today, Yesterday and older local dates
  in descending order, with unknown dates last. Verify that a task appears
  only once as it finishes.
  Supply the initial thumbnail job first in the status response, followed by
  a running scan. The scan must appear first in the Activity queue. Both jobs count
  toward the badge. Queued jobs show no moving fill or percentage. Hide
  all-zero counts while queued and show them when work starts. Expand
  the queued card, finish the scan and start the thumbnail job. Verify the
  same card stays expanded with live progress and the count drops to one.
  Hold the count steady on a running card. Check that the dots beside its
  title cycle without shifting the heading or changing its accessible name.
  Check for static dots with reduced motion. Only running jobs show the dots.
  Pause and resume the job and confirm the dots disappear and return.
  Confirm that Pause is available before expanding the card and that Cancel
  thumbnails remains in Details.
- Hold generated preview preparation. Queue People and a Storage inspection.
  Confirm one running worker. Move Storage up, pause People, then pause the
  preview. Check that Storage runs automatically, People remains paused and
  the preview retains its progress. Cancel People, resume previews and check
  that no canceled request restarts. Verify disabled move controls at each
  end and stable card expansion after reordering. Cover worker failure and
  cancellation while paused. A paused inspection must retain its record and
  let other task types proceed. Two waiting inspections must not conflict
  with the catalog's single unfinished inspection constraint.
- Pause face matching after a photo. Verify no new photos are read while
  paused, then resume the same ticket and verify no duplicate detections.
  Check that **Thumbnail generation queued** is the heading and the library
  is the caption. Running, paused, stopping and past cards must also lead
  with the action or result. Check the status in accessible progress text.
  For running jobs with known totals, verify the task above the bar and the
  library name, processed count and percentage below. Check narrow cards
  with a long library name in both themes. Counts must wrap without clipping
  and nonzero issues must have an icon and text. Check empty results below
  the filters and the retry scope beside the action or stacked at narrow
  widths. Check the indexing estimate and
  pause state alongside the [scan timing cases](../crates/core/src/library/scan.rs).
  Unknown totals, insufficient samples, exhausted inventories and paused scans
  must not show a numeric time estimate. Check that a new status refresh cannot
  replace pause or stop messages with a running estimate.
  For indexing and thumbnail preparation, check the [shared time formatter](../crates/core/src/library/job_control.rs).
  Verify that 355 minutes reads “About 5 hours and 55 minutes remaining”
  and that 59 minutes and 59 seconds rounds to “About 1 hour remaining”.
  Cover singular units, whole hours, waits under a minute and the thumbnail
  estimate in the preparation banner.
  The [native Activity suite](../tests/desktop/jobs-page.e2e.mjs) checks a
  modal drawer over the mounted workspace, Escape, focus return, scan detail
  filters, keyboard library selection from Settings, actual thumbnail-job
  creation, both window widths, preserved gallery state and the generated-source audit.
  Wait for the initial scan, previews and full gallery before selecting one
  photo and scrolling. After a retry and a round trip through the narrow
  layout, verify the exact selected ID and nonzero scroll offset at the
  original window size.

- Expand multiple tasks in Photos. Verify the live issue shortcut and supported
  pause, resume and cancellation actions by ID. Check the Settings banner
  alongside preview controls. In Storage, keep one live inspection above a
  retained report or inside the open measurement dialog. Reopen Folder Sync
  during a comparison and select **Results**. Focus moves to the live
  comparison with a single cancel action. Cancel it and verify the live
  controls disappear.

- In [Settings](../src/components/SettingsScreen/SettingsScreen.test.tsx),
  check that both links for a saved library display its readable path and
  send only its root ID. Verify keyboard activation, repeat-click protection,
  error reporting and no form submission. Reject unknown IDs and added paths
  at the native boundary. The [Windows library tests](../crates/core/tests/windows_library.rs)
  must keep missing and replaced folders out of the platform adapter. On each
  target, manually confirm a generated folder opens directly in Explorer or
  Finder with the originals unchanged.
- The [Activity and Settings desktop test](../tests/desktop/library-maintenance.e2e.mjs)
  uses a generated library and a held thumbnail job. Verify the collapsed card
  shows progress without action buttons. Expand it to pause and resume the
  same job, then collapse it without canceling. Verify independent expansion,
  lazy scan details, issue shortcuts and supported controls in component tests.
  Follow an issue shortcut through completion and verify that its selected
  filter stays open. Collapse it and reopen Activity from the sidebar.
  The card must stay collapsed without fetching details again.
  Check the removal dialog's target and nonzero preview count. Escape must
  retain the library and return focus. Confirm at 660 × 560, require completion
  inside the dialog, check the other library and its indexed preview count
  and verify all nine source files. The generated comparison fixture must
  also finish with its catalog registration removed and its source intact.
  [Dialog tests](../src/components/LibraryMaintenance/LibraryMaintenance.test.tsx)
  cover preparation, cache-only scope, errors, fresh review and refresh failures.
  [Native cache tests](../crates/core/src/library/cache_cleanup.rs) must preserve
  unrelated files and reject malformed names, hard links, unexpected content,
  Windows sharing conflicts and redirected directories. While both cache
  handles are live, publish a sibling catalog snapshot, reject a second copy
  to the same name and independently reopen the first. Also verify repeat
  cleanup, empty caches and maintenance admission during active jobs. The
  [Windows library tests](../crates/core/tests/windows_library.rs) require a
  fresh review after a sharing conflict and verify the photo, its sidecar
  and an unindexed neighbor byte for byte after cache and library removal.
  Verify that Library locations, Scan settings and the dialog show
  `\\?\E:\2011` as `E:\2011` and preserve the server and share in UNC paths.
  Ordinary paths, volume GUIDs and macOS locations must stay intact.
  Relinking and removal must keep using native IDs.

- The [map desktop suite](../tests/desktop/map.e2e.mjs) dismisses Map filters
  with the close button and Escape. After each action, check together that
  the trigger has collapsed, the dialog has unmounted and keyboard focus
  has returned to Filters before resizing or reopening it.

- The [map scan regression](../tests/desktop/map-scan.e2e.mjs) expands a generated
  scan while Map is open. The first marker and strip image keep their DOM nodes
  and sources, the existing count increases and a new location gains a preview.
  Verify all nine fixture files are unchanged. [Geography tests](../crates/core/src/library/geography/tests.rs)
  cover a later ID sorting before the first and a filter excluding the first.
  MapScreen must withhold stale actions until matching revisions arrive.

- The [map handoff readiness regressions](../tests/desktop/map-photo-handoff.test.mjs)
  cover invalidation after an earlier enabled observation, disabled/missing Map
  actions and detached/replaced controls. Native Map → Photos activation checks
  readiness and clicks in one WebView turn, then requires explicit scope in Photos;
  the generated nine-file audit and both-width chip geometry remain mandatory.
  CI retains the map-handoff screenshots and receipt under `.context/map-photos/`.

- The [PlaceSearch component cases](../src/components/PlaceSearch/PlaceSearch.test.tsx)
  verify close without a filter change, returned input focus, explicit click-to-reopen,
  an open dialog and exactly one clear callback. Wait for the previous dialog to
  disappear before reopening; a button found during exit can detach before a click.
  Calling `focus()` on the already-focused search input does not reopen the picker.

- Windows page-chrome selection checks deliberately establish native cursor hover and
  then require exact hidden controls after moving both cursor and focus away.
  Synthetic DOM pointer events alone do not establish CSS hover coverage.
  The [readiness regressions](../tests/desktop/photo-controls-ready.test.mjs)
  cover partial discovery/previews from invalid generated media and reject missing,
  unfinished, failed or mismatched preparation jobs. Even after the jobs settle,
  wait until the preparation banner disappears and the unfiltered gallery count
  matches the generated root before selecting the first tile. Keep the direct
  checkbox hit test after resizing. Partial jobs provide no integrity evidence.
- Component/browser cases do not establish native OS behavior. Instrumented native
  cases do not certify installed/signed packages or authorize real-library mutations.
- In the [catalog migration crash test](../crates/core/src/catalog.rs), run
  each schema from 2 through 16 in a separate child for each exit point
  (after snapshot, before commit and after commit). Allow up to 60 seconds
  per child. A timeout must stop the child and fail with its schema and exit
  point. Require exit code 73, the expected recovered schema, catalog identity,
  retained user data and a readable pre-migration catalog.
- In the [generated rename controller tests](../crates/core/src/executor/rename_fixture/controller.rs),
  require completion and fresh approval after reopening, including reverse
  execution and restored file identities. Allow a slow plan to keep making
  progress. Fail after 30 seconds without a new durable move, and bound the
  whole stop/continue and forward/reverse scenarios at 90 and 120 seconds
  respectively.
- Generated source manifests and native fixture audits must remain unchanged.
  Do not run discovery, mutation, backup or restore tests on a personal library.
- Exact/normalized/property duplicate evidence, checksum changes, preview readiness,
  source accessibility and recoverable backup versions are different claims.
- Report failed attempts, skipped cases, missing platform coverage and reused
  evidence explicitly. A pending or canceled CI job is not a pass.
- Keep the default execution gates closed until the applicable full preservation,
  native recovery and release obligations pass. See [Release status](RELEASE_STATUS.md).

## Preserved acceptance obligations

The original [AC backlog](changelog/2026-11-09/docs/ACCEPTANCE_TESTS.md),
[PS failure catalog](changelog/2026-11-09/docs/PRESERVATION_TESTS.md), extension
tests and milestone evidence remain in the [archive](changelog/README.md).
Their relocation does not remove required tests, turn an unimplemented plan into
a feature or mark a release gate complete.
