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
| Display and filters                 | Independent drafts, Apply/Cancel/Escape, focus return, query/selection retention and compact slider access                                            | [Display panel](../src/components/DisplayPanel/DisplayPanel.test.tsx), [display native suite](../tests/desktop/display-menu.e2e.mjs), [FilterPanel](../src/components/FilterPanel/FilterPanel.test.tsx) |
| Selection and favourites            | Exact rest/reveal states, keyboard reachability, confirmed catalog saves, errors, busy guards, aligned nonoverlapping controls and no original writes | [AssetTile](../src/components/AssetTile/AssetTile.test.tsx), [page chrome](../tests/desktop/page-chrome.e2e.mjs), [appearance](../tests/desktop/appearance.e2e.mjs)                                     |
| Albums and tags                     | Empty/explicit picker mode, atomic creation, persistent catalog membership, duplicate-name errors and retained pending saves                          | [AlbumEditor](../src/components/AlbumEditor/AlbumEditor.test.tsx), [Albums native suite](../tests/desktop/albums.e2e.mjs)                                                                               |
| Viewer                              | Guarded original/preview routes, image limits, bounded retry, neutral light/dark controls, minimap pan, filtered navigation and return focus/scroll   | [PhotoViewer](../src/components/PhotoViewer/PhotoViewer.test.tsx), [viewer controls](../tests/desktop/viewer-controls.e2e.mjs), [format suite](../tests/formats/native.e2e.mjs)                         |
| Map and search                      | Indexed GPS/zero values, bundled places, bounded clusters, explicit photo load/handoff, marker geometry, neutral zoom and explicit-only NASA requests | [MapScreen](../src/components/MapScreen/MapScreen.test.tsx), [map suite](../tests/desktop/map.e2e.mjs), [map handoff](../tests/desktop/map-photos.e2e.mjs)                                              |
| Catalog metadata exports            | Source/sidecar retention, new-output publication, exact selection/version review, conflicts and retained tag history                                  | [Metadata native suite](../tests/desktop/metadata-export.e2e.mjs), [core export adapter](../crates/core/src/library/metadata_export)                                                                    |
| Utilities and Jobs                  | Actual job IDs/states, bounded results/history, partial/offline coverage, baseline acknowledgement and explicit failed-run retry                      | [InspectionScreen](../src/components/InspectionScreen/InspectionScreen.test.tsx), [utility native suite](../tests/desktop/utilities-scans.e2e.mjs), [Jobs](../tests/desktop/jobs-page.e2e.mjs)          |
| Structure and selected-photo plans  | Paged whole-catalog review, examples labelled illustrative, metadata/missing-date rules, presets, revalidation, simulation and closed execution gates | [Structure native suite](../tests/desktop/structure-formatter.e2e.mjs), [OrganizationDestination](../src/components/OrganizationDestination/OrganizationDestination.test.tsx), Foundation               |
| Recovery and experimental workflows | Generated-scope authority, durable records, byte/version/neighbor survival and separate process/transport evidence                                    | [Catalog suite](../wdio.catalog.conf.mjs), [native CI](../.github/workflows/check.yml), [transport CI](../.github/workflows/m4-transports.yml)                                                          |
| Production exclusion                | Empty/missing inventory refusal, default feature graph, reviewed helper resources and no fixture/test server in production                            | [Release policy regressions](../scripts/tests/release-policy.test.mjs), [production preflight](../scripts/release-check.mjs)                                                                            |

## Scope of a pass

- [Startup and navigation](../src/components/App/App.test.tsx) must preserve
  distinct failure messages, show a shared failure once and retry failed
  requests together. Check the Library button's accessible name in the icon
  rail and confirm Jobs is unavailable until status loads. Verify the complete
  Structure Formatter label at compact width. The [notification fixture](../tests/desktop/error-toast.e2e.mjs)
  checks that the picker error clears both the sidebar and the folder button.
  After the sidebar settles at each width, showing the error must leave the
  welcome section in the same position.
- [Empty Photos results](../src/library/emptyLibrary.test.tsx) must preserve
  library and tag filters when clearing search and return focus to the search
  field. Cancel a filter draft and verify focus returns to Review filters.
  Offline and pending results must never imply a completed empty library.
  Review scan settings opens the selected library without initiating a scan.
  In [place search](../src/components/PlaceSearch/PlaceSearch.test.tsx), the
  first Escape with suggestions open must leave the typed text intact.
- [Duplicates](../src/components/InspectionScreen/InspectionScreen.test.tsx)
  must open directly on Match mode without an introduction, a settings
  disclosure or an automatic first scan. Check that Scan settings reopens
  the selected mode after a scan. Keep the Integrity and Storage introductions.
- [Folders](../src/components/FolderExplorer/FolderExplorer.test.tsx) must show
  the filtered library count, clear a search in place and expose paging when
  another page is available. Verify Back still works from the library list.

- For [catalog startup](../crates/core/src/catalog_restore/activation/tests.rs)
  on macOS, simulate a device renumbering with a disposable catalog. Verify
  the same catalog ID opens using live handles, with unchanged owner marker
  and Keychain generation. Reject a missing record, wrong volume UUID,
  changed path or byte-identical replacement. A blocked selection must show
  the native error and quit without a setup panic or library startup.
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
  sidebar still stages filters. Check the selected report's status in Measurement details
  and verify that incomplete scans still show warnings.
  With all files loaded and no warnings, verify the toolbar follows the drive
  bar without a counting accordion or a paragraph about loaded observations.
  Check that the map has no instructional footer and neither Map nor List
  shows the retained folder totals accordion. Open a folder from the map,
  check its file count and size, then return with Parent folder.
  Verify that scan and file times use relative labels, refresh across
  minute boundaries and expose local dates on hover. Missing or invalid file
  times must stay unknown.

- **Viewer zoom** must reach the same pixel scale in fewer steps for a smaller
  image in the same viewport. Check sharp pixels at maximum, a cached preview
  replaced by its original, resize at maximum, pan position across steps and
  reset to fit on navigation. Keep at least one zoom step for tiny images.
- **Mouse wheel in photo viewer** defaults to Zoom for new and legacy settings.
  Verify zoom limits, small wheel deltas, modifier keys and horizontal scrolling.
  Discard must restore the saved choice. On macOS check that saving Scroll
  permits native scrolling over zoomed photos and keeps the zoom level unchanged.

- [Structure Formatter](../src/components/StructureFormatter/StructureFormatter.test.tsx)
  opens without the introductory scope block. **Year → Month** and **Original**
  are selected. At both desktop widths all five layout choices must fit inside
  their control. Check that the example filenames and the disabled execution
  reason remain readable. The whole-catalog scope and separate selected-photo
  defaults stay unchanged.
  A custom missing-date folder must be a single valid name. Check that examples,
  saved presets and [native review](../tests/desktop/structure-formatter.e2e.mjs)
  agree on that folder and respect stem case. After editing the folder, focus
  the selected stem case and confirm all five rule groups still occupy space.
  Use the arrow keys to select lowercase and then uppercase. Dated and
  date-independent paths stay unchanged. Reject unsafe names and
  selected-photo plan creation for custom rules.

- [Preparation banner](../src/components/PreparationBanner/PreparationBanner.test.tsx)
  checks cover the alert count, pause and stop icons in that order. At zero
  issues the alert must disappear. Verify accessible labels, pending states,
  stable native job IDs and one-row layout at 1180 and 660 pixels. Selecting
  the alert must open only the matching job in Jobs, show the Issues filter
  for scans and exclude ordinary skips. Verify thumbnail issues, completion
  during navigation, return focus and a fresh sidebar visit without a filter.
  The [native Jobs suite](../tests/desktop/jobs-page.e2e.mjs) checks that both
  the instrumented window and document titles read `[Testing] Stillharbour`.
  Keep the ordinary title `Stillharbour`.

- [Jobs component cases](../src/components/JobsPage/JobsPage.test.tsx) verify active/history
  separation, terminal retry and recovery review, empty/connecting states and the
  thumbnail library menu's explicit ID, pending guard, unavailable entries and errors.
  Check All, Skipped and Issues on both active and past scans. Verify overlapping
  entries, empty filters, the 200-entry limit, refresh with a selected filter and
  no new request on filter change. Cached thumbnails must not appear as skips.
  In expanded details with issues, verify a single retry for a finished scan or
  thumbnail job and no retry for active work. Confirm the whole-library scope,
  pending guard, preserved filter on failure, separate refresh errors and
  Current Jobs focus after a confirmed start. In the Windows and macOS Jobs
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
  JPEGs. Check that unknown helper output cannot become user text and
  known access errors identify permissions, storage or connection problems.
  The [native Jobs suite](../tests/desktop/jobs-page.e2e.mjs) checks both tab views,
  scan detail filters, keyboard library selection, actual thumbnail-job creation, both window widths
  with content-sized tabs flush below the header, a bottom border only and no introductory copy,
  preserved gallery state on sidebar Jobs return and the generated-source audit.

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
  unfinished, failed or mismatched preparation jobs. A settled partial fixture is
  not a successful integrity check.
- Component/browser cases do not establish native OS behavior. Instrumented native
  cases do not certify installed/signed packages or authorize real-library mutations.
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
