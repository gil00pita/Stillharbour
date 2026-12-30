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
On Windows, the main window uses the bundled Stillharbour icon for both the
title bar and the taskbar.
The displayed version comes from the Tauri package. [Tagged test builds](DEVELOPMENT.md#tagged-test-installers)
use the tag without the leading `v` for both the app and installer.

| Area                    | Implemented behavior                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library                 | Native folder selection, nonoverlapping root registration, scan filters, discovery, preview preparation, pause/resume/cancel, reconnect and retained offline observations                |
| Photos                  | Timeline, uniform grid, image-free text list, folder browsing, bounded feeds, indexed date navigation, filename/date/place search and query filters                                      |
| Presentation            | Local Inter, shared Chakra theme and recipes, system appearance with saved override, separate Display options and Filter panels, thumbnail scale and floating selection actions          |
| Viewer                  | Admitted original bytes or explicit preview fallback, themed viewer buttons, zoom/pan with an interactive minimap, filmstrip, Info, filtered navigation and return to the invoking photo |
| Catalog organization    | Favourites, ratings, tags, captions, reject flags, virtual albums, tag-derived albums, saved searches and reviewed tag-history operations                                                |
| Exports                 | Reviewed new portable SQLite catalog and XMP outputs with native destination checks; no original media in a catalog export and no source-sidecar rewrite                                 |
| Map                     | Bundled offline world geometry, themed zoom controls, local city/country search, indexed GPS clusters, explicit transfer to Photos and optional NASA satellite overview                  |
| People                  | Live local face grouping, reviewed merges and per-photo name tag edits shared with Photos and Albums / Tags                                                                              |
| Utilities               | Read-only duplicate evidence, integrity inspections, storage accounting and source/destination Sync comparison, with retained reports and explicit retry/error states                    |
| Structure               | Whole-library paged preview using the chosen layout, date/location/tag/camera/custom rules, session presets, review filters and a revalidated simulation that changes no files           |
| Selected-photo planning | Bounded template previews, companion/destination review, retained template versions and immutable plan drafts; saving or exporting a draft grants no execution authority                 |
| Activity and Settings   | Inline progress, a sidebar count and an Activity drawer with controls and recent history, thumbnail generation by library, settings and cache maintenance                                |

A new library requires an empty local directory and an explicit Year,
Year → Month or Year → Month → Day layout. Recheck identity, volume and
all entries after native confirmation. Create a Photos root and a separate
hidden `.stillharbour` catalog directory. The native backend always creates
Photos as Managed. Import always adds a referenced folder. Omit the new-folder
permission default and the creation permission switch. Existing permissions
and their safety checks remain in force. Reopen to activate the new catalog.
Retain existing catalogs in place. First run offers four initially off switches.
Save requests only for the newly created catalog on this computer. Quick creation
skips services. Show queued tasks and setup reminders in Activity with cancellation
or dismissal. Once media is indexed, folders are online and discovery is idle,
hand off one local face scan to People and one exact-content inspection of indexed
media and companions to Duplicates, only as selected. Preserve scan admission,
review, checkpoint and batch limits. Hand off to the catalog Activity queue
without duplicate cards or counts. Reuse saved face results on reopen.
Never replay consumed requests on restart.
Mobile sync requires a valid address in the next step. Hostname is optional
otherwise. Backup offers profile setup on reopen or from Activity. Clear the
backup reminder on profile creation. Neither choice authorizes schedules,
transfers or phone pairing. See [ADR 0108](decisions/ADR-0108-library-home.md).

**Import existing library** is available on first run and in Settings.
After native review, append only the selected Stillharbour library's
`Photos` folder to the local list. Keep the open catalog, existing roots
and source files intact. Start no scan. A transferred library can use
different native identities. Never follow embedded paths or activate a
foreign database, credentials, schedules or approvals.

**Settings → Structure Formatter** edits the catalog's preferred rules on this
device. Block navigation during preview and validation, and while changes await
save or discard. Saving a rule cannot execute a plan or move files.

**Photos → Import** and the existing rootless catalog header offer Folder, Camera or
device, Server or NAS and Web URL. [Import sources](IMPORT_SOURCES.md)
describes the supported paths. An explicit HTTPS handoff requires native
confirmation. Every choice ends with a native folder selection and a reviewed
read-only scan. No automatic copy, browser download detection, network login
or device pairing occurs.

Utilities must leave a read-only library and every descendant unchanged.
Catalog edits, checks, reviews and reads for a separate approved output may
continue. No creation, deletion, moves, metadata writes or replacement
within the root are permitted. An output cannot contain a read-only library
either. Registration and relinking exclude application data and its ancestors.
A permission change requires the same verified folder and no overlapping
writer. Switching to Read only clears the preferred import destination for
that root. Switching back to Managed cannot revive a stale preference.
Stored plans and repository checks that may create lock files must still
satisfy the current grants.

In the experimental snapshot workflow, an approved restore to a separate
new folder can proceed when the original folder is confirmed missing on the
same volume. Require the current catalog and historical snapshot to identify
the same source. A replacement or an inaccessible parent blocks this recovery.
The [read-only decision](decisions/ADR-0106-read-only-import.md) records the
native checks. Production restore remains gated.

The [user guide](USER_GUIDE.md) describes these workflows. Platform and decoder
limits are in [Format support](FORMAT_SUPPORT.md). A missing or unsupported field
is not filled with invented metadata or production sample data.

The sidebar defaults to an icon rail at viewport widths up to 600 CSS pixels.
An explicit session toggle takes precedence. Startup connection and preference
failures share a persistent retry panel. In-session error notifications leave
the sidebar available. Activity requires a loaded library status.

Place the Theme segmented control at the top of Settings. The three options
are System, Light and Dark. System is the default and follows OS changes
while the app is open. Keep System selected as the appearance changes.
Save the preference immediately on this device, independently of catalog
defaults. Preserve existing light and dark choices. Page headers have no
theme button.

Activity opens a right-hand drawer over the current page. Preserve the selected
sidebar destination, scroll position, photo selection and unsaved form inputs.
Close with Escape, the close button or a click on the backdrop. Restore focus
to the opener, falling back to Activity if a task finished and its issue button
disappeared. The sidebar badge counts unfinished library tasks and hides at zero.

Keep Photos and Settings scan and preview controls inline. Show the leading
task first and let users expand the others without changing pages. Show the
issue count before Pause and Stop and hide it at zero. The count opens the
matching details in Activity with Issues selected for scans. Preserve expanded
details as tasks finish. The sidebar opens Activity without preselection.
Start manual thumbnail generation from Settings → Preview cache using the
online library picker.

In Duplicates, Integrity and Storage, show the active inspection above the
report, including when an earlier report is selected. While Storage measurement
is open, keep its controls inside the dialog. Folder Sync shows a single
comparison status and cancel action, separate from any retained report.
Comparison history stays in Folder Sync. The
drawer covers the bounded records returned by library status.

Run file scans, thumbnail preparation, face matching and library inspections
through [one native queue](decisions/ADR-0112-activity-queue.md) per catalog.
Give the first ready, unpaused request the next turn. Keep initial preview
generation dependent on successful or partial discovery. A paused inspection
retains its catalog record and blocks subsequent inspections only.

Show the current task above waiting cards in priority order. Display the
queue position and any prerequisite. Let users move waiting or paused tasks
up or down without preempting the running task. Allow Pause and Resume on
the collapsed card. Pausing a running task retains the slot until the worker
acknowledges a safe boundary. Skip paused work until resumed. On completion,
failure or cancellation advance automatically. Preserve completed work and
job identity. Queue order is session-only.

Show current and past jobs as individually expandable cards. Keep status,
progress, counts and available estimates visible when collapsed. Details
reveals cancellation and saved information. Other workflows expose only
supported actions. Preserve aggregate copy I/O controls outside individual
cards. Expanding a card does not change job state.

Keep expansion tied to the job ID. A queued scan or thumbnail job has a
static empty track and a queue label without a percentage. Other queued
cards also avoid animated progress. Omit the scan or thumbnail count row
only while queued with all displayed counts at zero. Keep queued and paused
work in the count. Follow unfinished work with recent outcomes grouped by
local start date, newest first. Label today and yesterday, show older dates
and keep undated playback information separate.

On startup, on notification and at the safety interval, compare the authorized
folder inventory with catalog paths, identities and revisions in bounded batches.
Skip clean roots without creating a job. For changed roots, process new, changed
or stale entries and retain valid metadata for unchanged files. Establish absence
only through a completed directory enumeration with a revalidated root. Preserve
manual rescans, interruption recovery and explicit filter changes.

Reconcile unfinished scan and thumbnail records against native worker ownership
on status refresh. Move ownerless work into interrupted history, retaining counts,
issues, inventory and cached previews. Keep live queued/paused work and the initial
thumbnail job awaiting discovery. Canceling an already finished job preserves its
outcome and refreshes the list. Older status responses cannot replace a newer
request's result and bring a finished job back into the queue.

While a job reports `running`, cycle up to three dots beside its card title
even when the displayed percentage stays the same. Keep the title and controls
in place and exclude the dots from the accessible name. Show static dots for
reduced motion. Remove the indicator whenever the job leaves the running state.

In Activity, scan and thumbnail cards use the current action or outcome
as the heading in every state. Put the library name below the progress track.
While running with a known total, add the processed count and percentage
beside the library name. Label the processed count separately from the
indexed or generated count. Mark nonzero issues and unavailable previews
with an icon and text. Show filter results below the scan filters and
keep the retry scope with its action.
The native indexing estimate uses elapsed work time after filename discovery,
excluding pauses. Show it next to the task after at least three processed files
and one second of indexing. Never predict completion from an exhausted or
unavailable inventory. Only a completed scan can report 100 percent.
For indexing and thumbnail preparation, spell out hours and minutes in
remaining-time estimates. Round up to whole minutes before splitting into
hours, omit zero units and use “Less than a minute remaining” for shorter waits.

On Windows, index JPEG, PNG and WebP dimensions and embedded metadata
without decoding pixels or rendering a thumbnail. Retain the bounded source
read, content digest, worker isolation and revision checks. Report header and
metadata errors during indexing and pixel decoding failures during preview
generation. Successful indexing alone cannot establish image integrity.

Include MP4, MOV, AVI, M4V, 3GP and 3G2 in new scan defaults, regardless of
extension case. Keep stored filters and same-stem video companion handling
for metadata export unchanged. Keep the [FFmpeg probe](decisions/ADR-0103-video-compatibility.md)
out of the default app and playback authorization. In the Windows fixture
build, test HEVC MOV and MP4 through the supervised metadata and thumbnail
jobs. Exercise MKV and WebM through an explicit filter and identify their
container from the EBML header. Share the existing read limits, honor
quarter turns and isolate the experimental cache policy. Permit 10-bit
4:2:0 BT.709 SDR previews and tone-map tagged BT.2020 PQ and HLG
samples to sRGB in the experiment. Unsupported color combinations must
preserve readable metadata. Test transport and program streams, ASF, FLV,
MPEG-4 Part 2 AVI and ProRes MOV with explicit filters.

After an original fails to play, check the current catalog identity and
source availability before suggesting a retry. Only the Windows fixture
build may prepare a temporary MP4 after a separate request. Keep at most
one copy in memory per library, scoped to asset, revision and policy.
Revalidate the original on every range read. Expose progress, cancellation
and errors in Activity. No transcoder or copy action ships in the default app.

Check local video support once per app session when the gallery includes
an available video. Check the external VLC player separately from Windows
decoder readiness and the WebView’s advertised H.264, AAC, HEVC and 10-bit
HEVC playback support. Offer a dismissible notification, manual recheck and
a reviewed link to VideoLAN where appropriate. Never auto-install anything.
Keep missing or changed originals distinct from unsupported playback.

When direct AVI playback fails but the original is available, use a bounded
Motion JPEG frame index for play, pause and seek. Label video-only playback
when audio is present and no compatible audio decoder is available. On Windows
use an installed LibVLC 3 decoder in a bounded Stillharbour worker for other
supported AVI tracks. Keep the picture and controls in the viewer. Launch a
separate player only on **Open with → VLC**. Revalidate the video
and pass a read-only handle with a fixed demuxer. Never accept player paths,
media paths or launch arguments from the renderer.

For these six containers, read video track metadata through a supervised
seekable file worker. Show a film marker and a still frame in the gallery for
compatible H.264 and Motion JPEG tracks. Use the first indexed sync sample
even when it follows other pictures. On Windows with LibVLC 3 installed,
try a silent poster from one local sample for compatible MPEG-4 Part 2,
8-bit HEVC or unsupported H.264 frames. For limited-range HEVC Main 10
4:2:0 with consistent BT.2020 PQ or HLG tags, tone-map that still to sRGB.
Do not infer HDR from bit depth, guess conflicting colours, change the
original or convert playback. Retry previously failed thumbnails
on the next preview request. If no still is available, explain that the
user can open the video to try playback. Report duration, frame rate, video
codec, the first enabled ISO audio track's known codec,
dimensions and available creation time in Info. A frame is a derived preview
and never establishes whole-video integrity.

Start playback when the user opens a video. Clicking the picture pauses
or resumes playback in the direct player and both AVI fallbacks. Preserve
the dedicated playback controls. Keep gallery posters silent and static.
Offer a full screen button on every video player and restore the viewer
on Escape. Support play, pause, seeking and volume where the decoder permits. Keep the player mounted when opening Info or the filmstrip. Stop
playback on navigation or close. If playback fails, retain the available
poster and metadata, explain the failure and offer retry. Serve bounded,
read-only ranges of the current scanned video by ID and revision only.

Read camera and lens details, focal length, aperture, shutter time and ISO
when present. Accept padded camera names. Retain usable tags after optional
EXIF field failures and flag partial results. Convert eligible tagged RGB and
grayscale previews to sRGB. Report invalid or incompatible profiles without
silently assigning a different color space or changing originals. See
[format limits](FORMAT_SUPPORT.md).

Library locations, folder setup, scan settings and the removal dialog display
ordinary Windows drive and network paths without the extended-length prefix.
Preserve volume and device namespaces, stored paths and native IDs unchanged.
In Library locations and Scan settings, make the saved path a keyboard-accessible
link that opens the folder itself in File Explorer or Finder. Send only the root
ID. Check the native directory chain, folder identity and volume before opening
it. Report failures without starting a scan, relinking or submitting a form.
Keep picker and removal review paths informational.

Settings reviews library removal and preview cleanup in a modal dialog.
Keep preparation, scope, confirmation, errors and completion in the dialog.
Reviewing removal stops the selected library's work. Require a fresh native
plan after a failed confirmation. Removal forgets the selected catalog
records and their indexed previews. Cache-only cleanup spans all libraries
and retains their catalog records. Neither action changes originals or sidecars.

Settings shows one **Import destination** form. Catalog status updates
preserve the current selection without saving it. Switching catalogs
discards the unsaved choice and closes any pending reset review.

At the bottom of Settings, **Danger zone** offers a separate
[app reset](decisions/ADR-0115-app-data-reset.md). Show the affected data
and exclusions. Require an exact `RESET` and a native confirmation for the
current catalog ID and revision. Refuse active scans, transfers and
unresolved operation recovery. Warn that links and unsaved guest uploads
expire on quit. Recheck native identity, stop sharing and
drain work before clearing indexed previews, active catalog contents,
preferences, the local library link and WebView settings. Preserve the OS
binding and empty catalog shell, originals, sidecars, unrelated files,
backup repositories, recovery copies and OS credentials. Quit after cleanup
and report incomplete cleanup explicitly. Reopening starts library setup.

On Windows, validate the app-owned local NTFS cache and exact indexed PNG
names. Check file identity, type, size, signature and single-link ownership.
Request deletion on the validated handle and verify absence after close
before committing catalog changes. Missing previews are already clear.
Unverified files or a substituted directory block completion. Never sweep
unindexed files or use a source path for cache cleanup. While the cache or
startup selection is open, Stillharbour must be able to save an independent
snapshot beside the catalog without replacing an existing file. Keep the
catalog directory protected against rename and deletion during the upgrade.

The native window title starts with `[Testing]` in desktop-test builds.
Ordinary development and production windows retain the configured title.
Native debug builds share a per-user [development catalog](DEVELOPMENT.md#development-catalog)
and preview cache across worktrees. Release data and desktop-test fixtures
remain separate.

Current and past scan details filter the first 200 recorded entries locally
by All, Skipped or Issues. A skip that also counts as an issue appears in
both filters and once in All. Each expanded scan keeps its own filter during
progress updates. Thumbnail jobs show failures separately from cache counts.
Finished scans and thumbnail jobs with issues offer one retry action in
expanded details. It retries the library job by ID, independent of the
display filter. Confirmed retries focus the Activity heading after a successful
status refresh. Active jobs cannot be retried.

Scan and thumbnail issues explain the failed step, the known reason and
a practical next action. Distinguish an empty file, an unsupported format,
unreadable image data, unsupported embedded metadata, processing limits
and known file access problems when reported. Never infer damage from a
filename or an unsuccessful read. For older records without a reason,
explain that a retry can check again. Opening details does not read
originals or change the recorded job.

Thumbnail jobs prepare a gallery preview up to 256 pixels on its long edge.
Photos and Folders use the available rendition without a blur or timed reveal.
Show ready thumbnails as each batch returns. Keep overlapping previews
visible while checking the rest of the viewport. Ignore late results from
superseded requests.
During gallery scrolling, look up cached previews for visible photos only.
Once settled, request one display tier per photo, including bounded overscan.
Keep a smaller cached image visible until the larger one loads. Reuse older
cached tiers when available and keep offline and failure states explicit.

Backup, Folder Sync and Devices open separately from Utilities. Backup
opens on Overview with catalog locations and availability. Use the same
Windows display paths as Settings and keep the original native identities.
Devices explains the hostname prerequisite and links directly to Settings →
Hostname for setup or editing. Show the saved address when present and
disclose the pairing and upload limits. Neither view opens a
profile, starts a comparison or listens for connections. Only Folder Sync
loads comparisons and their usual read-only refresh. The Backups tab opens
snapshot setup and history. Keep the Structure Formatter layout menu
horizontal across presets and Custom. Show fixed settings with fewer than
six choices inline. Lists of saved records and folders can vary in length.
Restore reuses the profile and catalog recovery workflow without new profile,
backup review or scheduling controls. Keep each workflow's existing capability
checks, approvals and catalog-switch stop. No phone receiver ships.
The [mobile target](decisions/ADR-0107-immich-server.md) is Stillharbour as
the server for existing Immich and Pixels clients. The seven HTTP routes
are isolated Rust tests. The opt-in HTTPS probe is absent from normal builds.
Keep the entered hostname and port when switching DuckDNS, No-IP or Custom
in Settings and first-run setup. Revalidate the name for the chosen provider
and clear stale DNS feedback. Default new addresses to HTTPS (443). Offer
HTTP (80) for saving an unencrypted address and Custom port for HTTPS on
1024–65535. Retain existing custom ports. Show the scheme and omit default
ports in the preview, wizard review and Devices. Saving an HTTP address
grants no sharing or transfer authority. Offer a separate Local proxy port in
the wizard and Settings. Retain it per catalog and computer through hostname,
provider and external port changes. Show the local target separately in
setup review and sharing. Forget address resets both ports.
Enable Forget address only for a stored address. Forgetting clears the
form and any DNS feedback, including a lookup that finishes later.
Require native confirmation for a provider handoff or DNS lookup. A private
DNS answer grants no network or filesystem authority. Never claim pairing or
authorize freeing phone storage from these results.

Show a green circle for observed active Backup and Folder Sync jobs,
including folder comparisons. Show grey when idle or unavailable and
expose a text description in both navigation sizes. Devices stays grey
while no production receiver is available. A saved address, DNS result or
idle profile does not imply active work.

Integrity explains changed checksums, offline files and unchecked results
separately. The Backups tab distinguishes transfer, repository checks and verified
restores. Folder Sync identifies the copy direction and protects destination-only
files. Map distinguishes saved locations from current access and discloses
which areas Satellite sends to NASA. During catalog switch preparation, tell
users to wait. Show restart instructions after a prepared or unconfirmed result.

Batch actions show the selection count and identify all-results selections.
Tag editing keeps the selection visible and retains drafts while hidden.
Catalog provides direct navigation to collections, categories and reviewed
metadata export. Omit selectors with no choices after successful loading.

Show ordinary Windows drive and network paths throughout the interface.
Display `\\?\E:\2011` as `E:\2011` and `\\?\UNC\server\share\Photos` as
`\\server\share\Photos`. Apply the same formatting to tooltips, accessible
names and review paths. Preserve volume GUIDs and other device namespaces
without a drive or share equivalent. Native paths, identifiers and saved
bindings remain unchanged.

Use the same Chakra theme across setup, Photos, Folders, Albums / Tags, Map,
Utilities, Activity, Settings and the viewer, including menus and dialogs rendered
in portals. Use white in light mode and blue-grey in dark mode. Blue identifies
primary actions, focus and selection. Pair selected colours with visible
markers or labels. Use soft blue, mint, amber and lavender to distinguish
choices and library roles. Separate rounded controls and panels with spacing,
fills and borders. Omit shadows. Preserve contrast over photographs and
the meaning of user-assigned colours and storage category keys. Reuse the
folder illustration in setup, library views and the empty album collection.
Keep New album in the header and distinguish an empty collection from an
unsuccessful search.

Utilities open on the controls for the current task. Keep applicable settings
visible. Reserve disclosures for reference material and technical detail.
Group related settings in rows. Duplicates, Integrity and Storage show each
library's name, path, indexed count and availability above file scope. Offer
bulk selection for multiple libraries and show the selected count. Integrity
shows all four checks together. The scan action stays in view during setup.
Keep blocking reasons, incomplete coverage, manual review requirements and
baseline acknowledgement visible. Offer history once there are reports.
Folder Sync places source and destination together, separates comparison from optional
profile saving and keeps its I/O budget visible. The Backups tab groups profile controls
together, with separate catalog recovery, credential guidance and transfer limits.

Keep compact badges, counts and filmstrip labels at least 12 px at default
scale. Use 13 px for toolbar labels and supporting guidance. Limit extended
explanations to about 72 characters per line, leaving paths and evidence
tables their available width. Keep filenames separate from availability
in comparison captions and preserve the complete name on truncation.

Use the width left after navigation for Albums / Tags and viewer layout.
Keep the album search usable by folding secondary labels before the primary
label. Focus the name when creating an album and search when adding photos.
Searching, toggling a photo or retrying a preview must preserve the draft
without submitting it. Keep retry controls clear of selection and error text.
Reserve enough space for the controls on very wide or tall gallery tiles.
Fit the entire image inside the padded tile without distorting the original
aspect ratio. Include the padding in virtual row measurements.
The photo viewer's full-width bars above and below the canvas match
the navigation sidebar background in both themes.
The header shows the filename, Full screen, Open with, More options and Close.
The bottom bar groups thumbnails, slideshow and file facts on the left,
favourite, Info, text recognition and both quarter turns near the centre,
and the current zoom percentage, presets, slider, zoom steps and fit on the right.
Keep 44 px bottom button targets. Wrap groups at narrow widths. Info always
occupies a separately scrolling right panel beside the image. Both ends of the
filmstrip must be reachable, with the current thumbnail visible on resize.

Album filters preserve custom membership or the exact source tag through
search, live edits and reset. In selection mode, show a bottom toolbar with
labelled icons. Offer Select all before and after choosing individual photos.
Select all includes unloaded results in the current query and requires a
matching catalog revision. Mark loaded rows from that revision and show the
full selected count. Later selection changes supersede pending requests.
Windows shows application defaults as read-only. Settings warns before a
removal review stops jobs and explains when jobs block preview cleanup.
Maintenance confirmation requires a valid review for the requested target.

Place the Filter funnel immediately beside search, then the compact Display
options menu with a sliders icon. Keep Import last on the right. Anchor the
display draft to its button, size it to its contents and keep Apply, cancel,
Escape, outside dismissal and focus return independent of live filters.

The Photos toolbar shows the formatted total
of photos and videos matching the applied query beside the Photos title.
Include zero when known. Omit the count while unavailable and from Filters.
Update the gallery, thumbnails and count as valid filters change, keeping
the panel open. Coalesce rapid typing and slider movements. The X labelled
“Close filters” and Escape retain valid changes, including the last typed
value. Keep the previous valid dates during incomplete or reversed edits.
Keep library availability controls in Settings and selection on the toolbar.
Storage Explorer retains its own draft and Apply action.

Combine a metadata issue and camera text with the normal query across counts,
paging, albums, saved searches, navigation, dates and maps. Review missing
capture time, GPS, camera, catalog tags, creator or copyright separately.
A filesystem date is not a recorded capture date. Reserve invalid for
observations that fail the supported checks. Keep incomplete reads and
unverified attribution separately discoverable. Do not infer conflicts
from differing creation and capture times.

Open issue results with Info visible and retain its scroll offset between
photos. Save a single photo’s local time, paired coordinates, camera, creator,
copyright, tags including user-entered names, and optional album change in
one version-checked catalog transaction. Refresh the original result set,
retaining its filters and position where possible. Keep scanned evidence
and correction history. Clearing an override restores the recorded value.
Never write the file, sidecar or a guessed face association. See
[ADR 0114](decisions/ADR-0114-photo-metadata.md).
In photo filters, show Library and Sort as separate vertical lists
of radio cards. Keep All libraries, individual library file counts and all
five sort orders. Changing libraries clears the folder.
From date and Through date open Chakra calendars
on click or Down Arrow. Accept typed YYYY-MM-DD dates and block invalid
dates or reversed ranges. Escape dismisses the calendar first.
Show removable active filters beside Reset filters in the fixed footer.
Keep Reset accessible when chips wrap. Hide the chip list when empty.
Update the size labels during a drag and keep the handles under the pointer.
Give the slider independent open ends. Start in MB.
Switching between decimal KB, MB and GB preserves exact byte limits. Use
five whole stars for Minimum rating. Clear restores Any rating.
Use Chakra Tags Input for the single exact tag in the catalog query.
Enter or leaving the field turns the text into a removable chip. Typed
text also filters directly. Keep tag-based album membership fixed.
When an editable Tag field receives focus, offer up to five matching tags
with counts, most used first. Count each catalog photo or video once per
exact tag. Include missing media and skip files excluded from the library.
Break ties by label. Load up to 10,000 ranked labels on demand and reuse
them as the user types. Manual entry works if lookup fails.
Review flag uses three segments for all photos, rejected only and not rejected.
Use switches for favorites, tag descendants, missing files and the disabled
Similar groups option. Keep the tag descendants switch fixed for tag albums.
Photos distinguishes a completed empty library from unavailable folders and
unmatched searches. The empty library links to scan settings. Unmatched results
offer filter review and, when text is present, clearing just the search text.
Escape dismisses open place suggestions without clearing the input.
Folders shows library search counts, location-specific navigation and a clear
action for unsuccessful searches. Pagination appears for multi-page results.
Structure Formatter keeps its layout labels visible by stacking icons above
the text in narrow controls. Compact folder examples use larger labels.

Map clusters use the lowest matching catalog sequence in each visible cell.
Appending matches updates the count without replacing that cell's preview.
Catalog revision changes refresh markers and the selected photo strip in place.
Only matching map and photo revisions enable handoff. Filter changes invalidate
previous results and a different asset revision uses a new preview URL.
In Photos, keep the map area visible alongside a usable search field. Separate
the return and clear actions and focus search when clearing the location.

Play slideshow advances through the filtered neighbours every four seconds
until the end, a video, manual navigation or pause. Preserve native video
controls. Full screen covers the workspace and restores the previous window
state on exit. Each successful entry shows “Press Esc to exit full screen”
for three seconds without moving focus or resizing the photo. Escape exits
full screen before closing Info, recognized text or a slideshow.
While a viewer menu is open, Escape dismisses the menu and
arrow keys leave the current photo unchanged. Keep keyboard focus visible on
the photo canvas. Local OCR provides selectable text in place of Info.

Use revision-checked, rotated PNG previews for Print, Share, external editing,
Open with and system background or lock screen requests. Show availability
and limits. Copy file name and Copy file path copy catalog display strings.
Keep Delete disabled while the original-operation gates are closed.
See [ADR 0102](decisions/ADR-0102-viewer-actions.md).

The bottom toolbar saves left and right quarter turns in the catalog and
returns to fit after confirmation. Display rotation follows EXIF orientation.
Thumbnails, the viewer and its minimap use the same orientation. A changed
source revision invalidates the saved view and retains its history. Both
Read only and Managed folders leave source files and sidecars untouched.
Managed file rotation remains gated by exact-version recovery and native
failure tests. See [ADR 0101](decisions/ADR-0101-catalog-rotation.md).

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

Duplicates uses labelled radio groups for scope, match mode and content
algorithm. Hard-link exclusion stays visible. Property rules appear for
property matching. In Duplicates, Integrity and Folder Sync, Scan settings and Results
move focus between the setup and report without resetting choices. Indicate
the current section as the user scrolls. At narrow widths, Integrity, Folder Sync and
Structure Formatter keep each file and its labelled report fields together.
Storage shows measurement settings inline on first use. A visible **Scan settings**
button reopens them from the report at either width. The map uses the full
width until selection.

Storage results fill the available page width. The title bar provides live
filename and folder search and a Filter button with an active count. A right
sidebar stages file type, camera, modification age and minimum size as radio
cards until applied. Colour mode and grouping stay with the map.
Storage scan settings show the selected report's update time and status.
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

Structure Formatter shows a compact sample folder path beside each built-in
folder layout. Show each distinct date folder pattern once, independent of
filename choices. Place the layout types beside the list of patterns on wide
screens and above it in narrow windows or when editing a custom rule.
Editing rules sends no sample path requests. Keep Path template and saved
template controls visible. Preview restructure opens a review of current
and proposed paths, paired by file at every width.
The formatter supports Undated (default), Skip photo or a single custom
folder name for missing capture dates. A date-dependent rule falls back to the
original filename with the selected stem case in either folder. Custom folder
rules persist in presets and versioned templates and grant no planning authority.

## People

Scan all registered folders or one selected root on request. Process still
photo previews only. Keep face descriptors in a dedicated worker and discard
them after each scan. Show paged groups with face crops, full-photo context
and selection controls. A photo can appear in multiple groups but only once
per group. Keep unmatched single faces available. Report failed previews,
omissions and incomplete batches. Use the Photos preparation banner with
indeterminate progress during startup and library items checked once the
total is known. Show groups as faces arrive. Keep review, merge and editing
available during scanning. Arrivals during review start unselected. Cancelling
stops discovery and keeps partial groups and committed tags.

Prefer local WebGL acceleration for detection, landmarks and recognition.
If unavailable, use CPU. On a WebGL error or detected context loss, reload
the bundled models on CPU, retry the affected photo once and keep that
worker on CPU. Publish each photo once and surface CPU failures. Show the
active backend in People and Activity once a result returns. Report saved
reference preparation separately from library items scanned. WebGL may be
software-rendered. An entirely reused scan has no active backend.

Compare a face with up to three distinct examples per suggested group.
Keep the first as a fixed reference. Require close independent support for
a weaker match and keep ambiguous extensions separate for review. Never
learn additional examples from weak matches or assign names automatically.
A policy change invalidates previous suggestions for the next requested
scan. Preserve confirmed tags and reviewed positions.

Queue one requested face scan per open catalog. Reserve a single ticket
while waiting and support cancellation before matcher startup. Start
automatically when eligible. Apply the same rule to resume and subsequent
batches. On pause, checkpoint the latest completed photo before releasing
the slot. Never run file discovery and face matching together. Loading the
local matcher must not reload the window.

Changing pages leaves the worker running. Count the face scan once in
Activity while preparing, queued, paused or running. Show the selected scope and
the same progress as People. Allow cancellation of that request alone.
Keep the latest outcome in Activity for the current catalog session until
the next face scan. Do not add portraits or match data to Activity.

On return, show current progress or completed results and retain
the active review, draft name and selection during navigation. Save each
successful detection result in the catalog, including an empty result.
Match the photo ID, revision, rotation version and processing policy. Show
saved groups when People opens. Use **Scan changes** for new or invalidated
photos and **Rescan all** to repeat detection for the selected scope.
Both commands use the Activity queue. Offer Pause and Resume within People.
Rebuild visible portraits from previews and, only when new matches need
comparison, rebuild a reference from one previously located face per group.
**Clear results** removes derived matches in scope and preserves reviewed tags.

While scanning, keep a bounded recovery point in native memory for the open
catalog. After a WebView reload, offer explicit resume or discard. Rebuild
crops from checked previews and recompute recognition vectors inside the
worker. Reject a changed page prefix. Never restore approval or infer names
from tags. Completion, cancellation, discard and process exit clear recovery.

For one folder, show its name and item count once. For multiple folders,
use full-width radio rows for all folders or one folder, retaining counts
and offline labels. Require an explicit scan action in either case. Present
unnamed faces as Person 1, Person 2 and so on in a responsive portrait grid.
Keep Back to people at the top left below the header. Outline the reviewed
face in the full photo. When a group has a confirmed name,
offer All, Unnamed and Named filters for this batch. Preserve group numbers
across filters. Keep selection controls with the photos and place name and
merge controls beside the grid, or above it in a narrow workspace.

Place pagination below every People grid. Keep checked groups across pages.
Allow review of multiple checked groups together. Include each face’s previous
confirmed name when saving a merge. Reject conflicting positions, stale names
and duplicate photos atomically. Matches arriving after review opens start
unchecked.

Allow explicitly hiding a portrait or several checked groups from People.
Keep a Hidden filter with a way to show matches again. Remember only the
chosen positions on this computer for this catalog, photo revision and rotation.
Do not hide a person in new photos based on similarity, remove tags or affect
photo visibility elsewhere.

Show the proposed name change and selected count before any tag, merge,
replacement or removal. Only Confirm submits the reviewed selection.
Apply one explicitly confirmed name as an exact catalog tag to all selected
photo revisions in a single transaction. Preserve other tags. Group leftovers
for separate review. Merge selected matches under one name. Reusing an exact
name joins the same group and tag album. Allow replacement or removal of a
specified existing tag on selected photos only. Reject the entire edit if
any selected photo has lost that tag.

Save the reviewed rectangle with each confirmed name in the same catalog
transaction. Validate the source revision, current rotation version, unique
photo selection and position. Protect other faces in a shared photo.

When a photo opens, show each confirmed name below its saved face in the
viewer. Place the name above when space is tight. Use only positions for
the displayed photo, source revision and rotation. Keep names upright and
aligned through zoom, pan and resize. Keep the photo interactive. Offer
**Hide face names** and **Show face names** in More options for the current
viewer session. Keep the numbered outlines in Photo details available on
request. Neither view starts recognition or modifies the image.
Retire positions on source revision change or removal of the corresponding
tag. Keep existing tags without positions until explicitly confirmed.
A fresh scan can reuse a name only at its unambiguous saved position on
the same photo revision. Never propagate it to similar faces on other photos.
Keep crops and face descriptors out of the catalog. Store only suggested
positions and group IDs as described in [ADR 0113](decisions/ADR-0113-people-scan-cache.md). See
[People](decisions/ADR-0104-people.md) and
[confirmed face positions](decisions/ADR-0109-face-positions.md).

## Desktop sharing

Offer Share link in the photo viewer and selection toolbar, Share album for
custom and tag albums, and link management on Shared. Preserve
the separate **Share image file** action. Give each publication its own
`/s/<gallery-id>#<secret>` address. Copy or share the whole URL and keep the
secret out of request paths. Before review explain forwarding, saved
copies and desktop availability. Remember Don’t show again only on Continue
for this catalog and computer. Allow re-enabling the warning in Settings.

Review all 1–100 available still previews or reject the entire request.
Freeze re-encoded pixels with catalog rotation. Require explicit publication,
a valid draft and the same HTTPS origin reviewed from Settings → Hostname.
Use that saved hostname and public port without environment configuration.
Treat omitted HTTPS
ports and explicit `:443` as the same origin and omit `:443` from links.
Require the exact port for custom HTTPS origins. On publication or explicit web server enablement, bind
the shared listener to IPv4 loopback on the chosen local port (1024–65535,
default 47831). Keep that port out of the external address. Never silently
switch or substitute ports. If binding fails, retain the review for retry.
Preserve active links on their existing listener and reject a different port
until that listener stops. Browser visits to the desktop frontend must never
start catalog IPC. Open share links in the guest client after a credential-free
readiness check. If the proxy serves the frontend in place of the gallery,
explain how to correct the route without requesting credentials.

Default to seven days
with one and thirty days available, or a custom end date or number of hours or
days within one year. Label the download and upload permissions Downloader and
Provider. After publication show only the link to send and any generated
passcode. Offer Share photo in the viewer header and suppress the viewer
context menu so app-internal image addresses are not mistaken for links.
Allow an optional generated passcode or sender-chosen password. The guest
route must open independently of desktop IPC and show remaining time and the
expiry date. Grant viewing by default. Enforce opt-in preview downloads and
guest uploads independently on the server. A contribution goes only to a
bounded owner inbox, never into the shared set or the catalog. Show that
received copies last only for this session. Allow opening a re-encoded copy
for saving in a system app and discarding it.

Show shares on a dedicated Shared page. Keep the reviewed album name,
filenames and thumbnails private to the owner. Allow reviewing each snapshot,
copying its link, confirming revocation and extending its current expiry within
one year, by a later date or by added hours or days. Show each link's address,
whether it has been accessed, how many times and when last. Count successful
authorized gallery openings only, not rejected credentials, image requests or
expiry rechecks, and never expose counts to guests. Preserve the link,
credentials, permissions and contents on extension.
Reject stale changes and never restore an ended link. Open galleries refresh
their expiry. Deleting a share leaves the catalog and accepted uploads intact.
Closing the app or switching catalogs ends every link.
Keep a record of each share and its counts across restarts, shown as ended with
no address and no way to extend or revive it. Never save link secrets, passcodes
or passwords. Let the owner remove ended records. Catalog restore and app reset
delete the records.
See [ADR 0110](decisions/ADR-0110-desktop-sharing.md) and
[ADR 0111](decisions/ADR-0111-guest-permissions.md).

## Private browser login

Settings → Web server provides a separate Login password and enable switch.
Start off. Require a valid local port and a password before enabling.
Show a copyable HTTP login URL for this computer at the bound IPv4 loopback
port. Without a saved HTTPS hostname, allow only direct local login.
With a saved HTTPS hostname, also show its copyable login URL and accept
that exact origin through the private HTTPS proxy. Keep the address fixed
while enabled. Saving an address or a password must never enable login.

Serve the login page at the root. Require matching origins for all POSTs.
An authenticated browser may view paginated cached photo and video stills
from the current library. Re-encode visible pixels, respect catalog rotation,
and indicate unavailable previews. Exclude originals, paths, metadata, native
identifiers, catalog commands and uploads. Keep credentials out of URLs,
diagnostics and persistent application storage. Bound authentication attempts,
sessions and preview work. Changing the password or turning off browser access
revokes browser sessions independently of guest links. Quit, app reset and
catalog replacement must clear both forms of access. Give the standalone browser
view the Photos page's visual language: shared header, typography, spacing,
palette and photo grid, adapting to the browser's light or dark preference.
Keep it independent of the desktop catalog UI and its runtime. See
[ADR 0116](decisions/ADR-0116-private-browser-login.md).

## Closed execution gates

The shell reports `originalMutationsEnabled: false`. Both owned Cargo packages
have empty default feature sets. Production copy, in-place rename/move,
quarantine/purge, backup snapshots, restore and recurring execution remain
disabled pending their preservation and native acceptance gates.

`copy-workflow` and `backup-workflow` contain experimental implementation.
`desktop-test` additionally enables generated fixtures and WebDriver
instrumentation. These features are not accepted default production build inputs.
Their tests do not authorize operations on a real user library.

Beyond catalog rotation, image editing, provider-account imports and mobile applications are not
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
