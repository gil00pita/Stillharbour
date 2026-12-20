# Build capabilities

This is the current behavior reference for the code in this repository. The
original proposal and subsequent milestone specifications are preserved in the
[changelog snapshot](changelog/2026-11-09/README.md).

## Default application

Stillharbour is a native Tauri 2 desktop application with a React/TypeScript UI,
Chakra UI v3 styling, a Rust core and a local SQLite catalog. Originals remain in
their selected folders. Catalog annotations and derived previews live outside
source roots. No account, telemetry or cloud library integration is enabled.

Navigation, standard controls and Storage file categories use bundled Lucide
icons. Interactive controls retain accessible names in both themes. The
Stillharbour logo and product illustrations keep their original artwork.

| Area                    | Implemented behavior                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library                 | Native folder selection, nonoverlapping root registration, scan filters, discovery, preview preparation, pause/resume/cancel, reconnect and retained offline observations                   |
| Photos                  | Timeline, uniform grid, image-free text list, folder browsing, bounded feeds, indexed date navigation, filename/date/place search and query filters                                         |
| Presentation            | Bundled Inter, neutral Chakra styles, system appearance on first use, saved light/dark override, separate Display options and Filter panels, thumbnail scale and floating selection actions |
| Viewer                  | Admitted original bytes or explicit preview fallback, neutral viewer buttons, zoom/pan with an interactive minimap, filmstrip, Info, filtered navigation and return to the invoking photo   |
| Catalog organization    | Favourites, ratings, tags, captions, reject flags, virtual albums, tag-derived albums, saved searches and reviewed tag-history operations                                                   |
| Exports                 | Reviewed new portable SQLite catalog and XMP outputs with native destination checks; no original media in a catalog export and no source-sidecar rewrite                                    |
| Map                     | Bundled offline world geometry, neutral zoom controls, local city/country search, indexed GPS clusters, explicit transfer to Photos and optional NASA satellite overview                    |
| Utilities               | Read-only duplicate evidence, integrity inspections, storage accounting and source/destination Sync comparison, with retained reports and explicit retry/error states                       |
| Structure               | Whole-library paged preview defaulting to Year → Month, date/location/tag/camera/custom rules, session presets, review filters and a revalidated simulation that changes no files           |
| Selected-photo planning | Bounded template previews, companion/destination review, retained template versions and immutable plan drafts; saving or exporting a draft grants no execution authority                    |
| Jobs and Settings       | Content-sized Current Jobs/Past Jobs tabs with a bottom border, job controls, a library thumbnail-generation menu, library settings, preview-cache maintenance and saved preferences        |

The [user guide](USER_GUIDE.md) describes these workflows. Platform and decoder
limits are in [Format support](FORMAT_SUPPORT.md). A missing or unsupported field
is not filled with invented metadata or production sample data.

The sidebar defaults to an icon rail at viewport widths up to 600 CSS pixels.
An explicit session toggle takes precedence. Startup connection and preference
failures share a persistent retry panel. In-session error notifications leave
the sidebar available. Jobs requires a loaded library status.

In the Photos progress banner, show the issue count with an alert icon
before the icon-only Pause and Stop scan controls. Hide the count at zero.
Each control has an accessible name and a tooltip. Selecting the count opens
the matching job by ID, expands its details and selects Issues for scans.
Keep the linked details open in Past Jobs when the job finishes. Normal
sidebar navigation opens Current Jobs without preselecting a job.

The native window title starts with `[Testing]` in desktop-test builds.
Ordinary development and production windows retain the configured title.

Current and past scan details filter the first 200 recorded entries locally
by All, Skipped or Issues. A skip that also counts as an issue appears in
both filters and once in All. Each expanded scan keeps its own filter during
progress updates. Thumbnail jobs show failures separately from cache counts.
Finished scans and thumbnail jobs with issues offer one retry action in
expanded details. It retries the library job by ID, independent of the
display filter. Confirmed retries open Current Jobs after a successful
status refresh. Active jobs cannot be retried.

Scan and thumbnail issues explain the failed step, the known reason and
a practical next action. Distinguish an empty file, an unsupported format,
unreadable image data, unsupported embedded metadata, processing limits
and known file access problems when reported. Never infer damage from a
filename or an unsuccessful read. For older records without a reason,
explain that a retry can check again. Opening details does not read
originals or change the recorded job.

Photos distinguishes a completed empty library from unavailable folders and
unmatched searches. The empty library links to scan settings. Unmatched results
offer filter review and, when text is present, clearing just the search text.
Escape dismisses open place suggestions without clearing the input.
Folders shows library search counts, location-specific navigation and a clear
action for unsuccessful searches. Pagination appears for multi-page results.
Structure Formatter keeps its layout labels visible by stacking icons above
the text in narrow controls. Compact folder examples use larger labels.

Viewer zoom adjusts to the decoded image and available space. The buttons and
slider use three steps per doubling, with the final step set to eight CSS
pixels per image pixel or at least 1.25 times fit for tiny images. At high
magnification the viewer shows pixel edges. The same rules apply to cached
previews without changing original-image access limits.

Browsing defaults include a photo viewer wheel action. New and older preferences
without a stored choice use Zoom. Scroll preserves native scrolling within an
enlarged photo. This setting applies to the viewer opened from any browsing
surface and leaves gallery and map input unchanged. The native preferences
writer retains its existing platform restrictions.

Duplicates opens directly on Match mode before the first scan. Once a scan
is saved, Scan settings in the header reopens the controls above the results.

Storage results fill the available page width. The title bar provides live
filename and folder search and a Filter button with an active count. A right
sidebar stages file type, camera, modification age and minimum size as radio
cards until applied. Colour mode and grouping stay with the map.
Measurement details show the selected report's update time and status.
Report updates and file modifications show short relative times that refresh
while open. For fully loaded results without warnings, the results toolbar
follows the drive overview directly. Map and List share one folder navigator
and inspector. Neither view includes a separate folder totals accordion or
instructions below the map.
Storage presents one drive at a time. The bar spans its observed capacity
and distinguishes reported file-type allocations, other used space and
available space. Each storage scan retains per-volume type totals independent
of paging. Hard links contribute to a file type's physical allocation once
only when their type, logical length and allocation agree. Selected-scope
logical bytes remain separate from drive usage.
The existing scan scope and original-file protections are unchanged.

Structure Formatter supports Undated (default), Skip photo or a single custom
folder name for missing capture dates. A date-dependent rule falls back to the
original filename with the selected stem case in either folder. Custom folder
rules persist in presets and versioned templates and grant no planning authority.

## Closed execution gates

The shell reports `originalMutationsEnabled: false`. Both owned Cargo packages
have empty default feature sets. Production copy, in-place rename/move,
quarantine/purge, backup snapshots, restore and recurring execution remain
disabled pending their preservation and native acceptance gates.

`copy-workflow` and `backup-workflow` contain experimental implementation.
`desktop-test` additionally enables generated fixtures and WebDriver
instrumentation. These features are not accepted default production build inputs.
Their tests do not authorize operations on a real user library.

Basic image editing, provider-account imports and mobile applications are not
implemented product capabilities. Their earlier plans live only in the archive.
No release, filesystem or format claim follows from a navigation label, a fixture,
a responsive page or an enabled experimental compile flag.

## Binding constraints

- On macOS, a changed device number after restart can be reconciled for
  a confirmed default catalog on one volume. The native owner record must
  match the original path and directory IDs, and the existing Keychain record
  must verify the catalog path, volume UUID, file ID and link count. Only live
  identities are used to open SQLite. This check grants no creation permission
  and leaves restore descriptors and library root approvals unchanged.
- Follow the [preservation contract](PRESERVATION_CONTRACT.md). Read-only work
  leaves original bytes, names and descriptive metadata unchanged.
- Rust owns filesystem authority, database writes, credentials, worker admission
  and validated native identities. Renderer commands carry typed data and IDs.
- Keep queues, concurrency, feeds, cache keys and worker resources bounded.
  Offline and inaccessible scopes must not be interpreted as empty.
- Preserve typed failures, retained baselines and truthful coverage. A checksum
  mismatch proves change, not damage; a thumbnail proves neither integrity nor recovery.
- Keep test ports and fixture adapters out of default production builds.
- [Release status](RELEASE_STATUS.md) governs unqualified distribution, recovery,
  performance and accessibility claims. Historical acceptance obligations remain
  preserved; this documentation reorganization does not relax them.
