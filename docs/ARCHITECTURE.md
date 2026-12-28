# Architecture

Stillharbour is a modular desktop application. The renderer presents catalog
state; the Rust backend is the authority for native access and safety decisions.

## Runtime boundaries

| Layer               | Implementation                                                                                               | Responsibility                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Interface           | [src/components](../src/components), [shared hooks](../src/hooks)                                            | Typed requests, local drafts, navigation, accessible controls and bounded photo presentation                         |
| Desktop shell       | [src-tauri/src/main.rs](../src-tauri/src/main.rs), [capabilities](../src-tauri/capabilities/foundation.json) | Native startup, root selection, command admission, credentials and guarded protocols                                 |
| Domain and adapters | [crates/core/src](../crates/core/src)                                                                        | Catalog, business rules, read-only inspections, worker scheduling, operation planning and native filesystem adapters |
| Storage             | SQLite and derived caches                                                                                    | Stable catalog identity, observations, annotations, jobs and durable records; previews do not replace originals      |
| Workers             | Supervised native media/helper processes                                                                     | Bounded decoding and metadata work outside UI and async-executor threads                                             |

For [new local libraries](decisions/ADR-0108-library-home.md), native startup
resolves the app-data link to the hidden `.stillharbour` directory before
opening the SQLite actor and starting workers. Its sibling `Photos` is the
initial media root. Existing catalogs retain their current locations.
Importing another library uses the existing root list in the active local
catalog. Native code reads the bounded library record and SQLite header,
rechecks the selected Photos directory and appends it without running a
scan. There is no attachment to a foreign SQLite database.

IPC bindings in [src/bindings.ts](../src/bindings.ts) are generated from Rust-owned
types. `npm run bindings:check` checks drift. Do not allow arbitrary shell, SQL,
executable paths or unapproved filesystem destinations from the renderer.

The `job_details` response carries a display path, message and category for
each retained scan entry. Rust classifies the stored codes and recognises
two older Unsupported messages for links and placeholders. The renderer
filters these records without interpreting filenames or starting native work.

On Windows, the [metadata worker](../crates/core/src/media/metadata.rs)
keeps the success array and returns a bounded, public error on extraction
failure with exit code 1. The [supervisor](../crates/core/src/library/workers.rs)
accepts only known error code and message pairs from that worker. For ExifTool,
it translates known JSON errors to fixed messages and discards unknown text.
A failed process never yields successful metadata. Raw diagnostics, stderr
and embedded values do not become issue messages. Older generic messages
are clarified on display without rewriting the catalog.

The [viewer adapter](../src-tauri/src/viewer_actions.rs) checks catalog
revision and orientation before decoding a bounded PNG from the existing
cache. It serializes local text recognition, preview copies and system
picture requests. The renderer can request an action and tier by ID.
It cannot choose an executable or pass a filesystem path. See
[ADR 0102](decisions/ADR-0102-viewer-actions.md).

The [video reader](../crates/core/src/media/video.rs) receives an inherited
read-only handle in a dedicated worker. It seeks to track headers and a
single video sample. The catalog keeps a null content digest for these partial
reads. The renderer receives normal cached PNG tiers and observed metadata.
See [ADR 0099](decisions/ADR-0099-video-posters.md).

The [video player](../src/components/VideoPlayer/VideoPlayer.tsx) sends
only the asset ID, revision and policy to the [playback protocol](../src-tauri/src/playback.rs).
The [native reader](../crates/core/src/library/playback.rs) rechecks the
video probe, availability and source identity for each bounded byte range.
The desktop webview decodes the stream. See [ADR 0100](decisions/ADR-0100-video-playback.md).

The [Activity queue](decisions/ADR-0112-activity-queue.md) grants one turn
per open catalog to discovery, background previews, face scans and library
inspections. Workers acknowledge pauses at safe boundaries. Status reports
waiting order and eligibility separately from persisted job history.

The [background preview job](../crates/core/src/library/rendition_jobs.rs)
prepares the 256-pixel tier. The [gallery plan](../src/library/renditionPlan.ts)
requests a single tier per visible or admitted overscan item. The native cache
lookup computes the candidate keys once per batch, including smaller tiers
and compatible processing policies. Each batch records cache use in one
transaction. Individual PNG reads recheck catalog ownership and file bounds
without writing to the catalog. The [preview hook](../src/library/previews.ts)
publishes each completed batch while the remaining requests are in flight.
After acquiring the source-volume lease the worker checks for publication by
another request before decoding. The 256 MiB cache only orders entries for
eviction when over budget. Existing 32-pixel previews remain readable.

## Catalog and source ownership

The catalog is a local SQLite database. The backend owns writes, bounded request
admission and its lifetime lock. Catalog startup and recovery validate persisted
identity and activation history; an inaccessible credential or unknown catalog
must not become a new empty catalog. Keep catalog UUIDs, native application IDs,
root IDs and credential scopes stable when changing display names.

Registered roots retain identity, mode, filters and availability. Read-only
reconciliation retains uncertainty for inaccessible or incomplete scopes.
Metadata and preview observations are revision-bound. Derived cache publication
does not prove full-media validity or original accessibility. Root registration,
catalog-only edits and reviewed exports use different authorities.

New catalog/XMP exports require reviewed native destinations, source checks and
no-replace publication. They never rewrite embedded source metadata by default.
Portable catalogs omit credentials, live root permissions and original media.

## Interface and map

Chakra styles live with their components; semantic tokens live in `src/theme/`.
`next-themes` applies local appearance without an executable inline bootstrap.
Inter font files ship locally. Dynamic virtual coordinates remain bounded inline
values. The only retained application CSS imports are dependency-owned font and
MapLibre stylesheets.

Photos and other browsers share typed catalog scopes and bounded feeds. Display
options are independent of query filters. Photo selection and saved plans grant
no mutation authority. Structure Formatter queries the whole catalog independently
of Photos' selection and uses bounded native result pages.

MapLibre uses bundled Natural Earth geometry. City/country lookup uses bundled
data. Only explicit Satellite selection admits the fixed NASA overview path;
the request transformer and CSP restrict that path. MapLibre receives concrete
palette colors rather than Chakra token-expression strings.

## Build boundaries

[Shell features](../src-tauri/Cargo.toml) and [core features](../crates/core/Cargo.toml)
default to empty. `copy-workflow` and `backup-workflow` contain experimental
execution. `desktop-test` enables those workflows plus constructor-owned fixtures
and WebDriver instrumentation. Default release preflight rejects experimental
features, test routes and instrumented resources.

Native test adapters accept only their generated fixture scopes. Passing those
tests does not enable real-library mutation or qualify a signed package.
See [Preservation](PRESERVATION_CONTRACT.md), [Development](DEVELOPMENT.md) and
[Release status](RELEASE_STATUS.md).
