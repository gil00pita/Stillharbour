# Use Stillharbour

Stillharbour indexes photo folders and stores organization in a local catalog.
Your originals stay in place. A catalog, thumbnail or inspection report is not a
backup of the photographs. Read [format support](FORMAT_SUPPORT.md) and
[release status](RELEASE_STATUS.md) for the build's limits.

## Add a photo folder

Select **Choose a folder**, review its name and scan settings, then select
**Save & Start scanning**. Additional folders must not overlap registered roots.
Selection authorizes the reviewed scan, not moving or deleting originals.
Use generated disposable folders for development tests.

New folders default to **Managed**. **Read only** saves a referenced root. Both
modes read originals in the default build; Managed is not a blanket write grant.
Settings lets you add folders, change scan scope or reconnect a moved folder
through native identity checks. A different disk at the same path is not
automatically trusted.

Advanced settings include extensions, hidden files/folders, exclusions, dates and
size limits. Minimum and maximum sizes each contain an amount and unit selector.
Discovery of a video or RAW extension does not imply preview/playback support.
Scan filters do not establish complete backup coverage.

Follow discovery and preview preparation in the progress banner and **Jobs**.
While a scan runs, use the two bars to pause it or the square to stop it.
When an alert icon and count appear beside those buttons, select the count
to open that job in **Jobs** with **Issues** selected. For thumbnails the
count opens the unavailable previews. If the job finishes while you are
reading, its details move to **Past Jobs**. Select **Jobs** in the sidebar
again to return to your photos.

Discovery can have no known total. Pause, resume, cancellation and retry use
the actual job state. Offline roots retain earlier observations and available
cached previews.

## Browse and select photos

Use **Photos** for the chronological canvas and **Folders** for indexed immediate
children. **Display options** contains Timeline, Uniform grid, Text list,
thumbnail size and grid fit. **Apply display** commits a draft; Cancel, Close and
Escape discard it. Text list mounts no photo previews.

The **Filter** icon opens query choices and shows their active count. Applying
filters is independent of display choices. Search accepts filenames and full
dates as `DD-MM-YYYY` or `YYYY-MM-DD`, using the catalog's capture-date policy and
existing fallback. Other active constraints still apply.

In Photos, when a search finds no matches, **Clear search** removes the text and returns
focus to the search box. Your other filters stay in place. **Review filters**
opens the same draft as the Filter button. Escape closes place suggestions
without erasing the search text. For an empty library after a completed scan,
**Review scan settings** opens Settings without starting another scan.

In **Folders**, search by library name from the library list or by filename
inside a folder. When there are no matches, **Clear search** keeps the current
location. Back retraces your steps. Up and the folder path appear inside a
library. Paging controls appear only when another page is available.

Hover or focus a thumbnail to reveal its checkbox and favourite heart. The heart
fills only after the catalog confirms the save. The **Select** checkbox icon
reveals selection controls; **Done selecting** clears selection and returns to
browsing. Right-click or press Shift+F10 on a focused photo for **Select** and
**Add to album**. Group selection covers displayed members; explicit all-results
selection can include unloaded matches. Batch actions appear above the canvas.

Appearance follows the system on first use. The header's sun/moon button saves a
light or dark choice on this device, taking precedence over system appearance.

## View and annotate

Open a photo for zoom, pan, filmstrip and **Info**. The viewer uses admitted
original bytes when supported, otherwise a labelled cached preview or explicit
unavailable state. Closing returns to the invoking photo and its browsing scope.
The close and previous/next buttons use the same neutral surfaces as other app
controls in light and dark appearance. The bottom toolbar icons follow the theme
foreground colour. **Edit** remains disabled.
Visual comparison of selected photos does not establish duplicate equality.

The zoom slider and buttons adapt to the photo and window size. Larger photos
take more steps to reach maximum zoom. At maximum, each image pixel spans at
least eight screen pixels across, with sharp edges for inspecting detail. If
only a cached preview is available, zoom shows the pixels in that preview.
Each new photo opens at **Fit image**.

In **Settings → Browsing defaults → Mouse wheel in photo viewer**, choose
**Zoom** (the default) or **Scroll**, then select **Save defaults**. With
**Zoom**, roll up over an open photo to zoom in and down to zoom out. With
**Scroll**, use the slider or buttons to zoom, then scroll through the enlarged
photo. The gallery, map and Info panel keep their usual scrolling behaviour.
Saving defaults is available on macOS. Windows uses the Zoom default while
preference saving remains unavailable.

Zoom in to show a minimap in the lower right. The outline tracks the visible
part of the photo. Click a spot or drag the outline to pan. With the minimap
focused, use the arrow keys to pan or Enter to centre the photo. **Fit image**
shows the whole photo and hides the minimap.

Favourites, ratings, tags, captions and reject flags save to the catalog, without
rewriting originals or source sidecars. Save caption/review drafts explicitly;
unsaved bounded session drafts do not survive app closure or catalog switching.

Open **Catalog** and **Saved plans** from the **Albums / Tags** header. Catalog
provides reviewed tag changes, retained undo history and observed-keyword import.
An edit made against an older catalog version needs a fresh review.

## Organize albums

**Albums / Tags** shows custom albums and tag-derived collections together.
**From tags** marks collections gathered from observed photo tags. A photo can
belong to several albums; membership never moves it.

Choose **New album**, enter a unique name, select photos and choose **Create album**.
Empty albums are allowed. In a custom album, **Add photos** adds up to 500 selected
members per save and retains existing members. Picker checkboxes stay visible
even when no photo is selected. Tag-derived albums follow their tags rather than
manual membership.

## Explore locations

**Map** opens a bundled offline world overview. Local city/country search works
without online geocoding. City filters mean within 25 km of the listed center;
country boundaries are approximate. Only indexed GPS can match. Missing GPS is
different from valid zero coordinates. Old observations may require an explicit
rescan to acquire previously unextracted GPS.

Use **+** and **−** to zoom or **Whole world** to return to the overview.
Markers load representative previews. Select a marker or explicitly request
photos to load the photo strip. **Show in photos** transfers the chosen map scope
to Photos, where its tag can be removed independently of filename/date filters.
Ordinary sidebar Photos navigation clears a previous map handoff.

**Satellite** explicitly loads NASA GIBS overview imagery over the internet. It
sends viewed tile areas to NASA, not your originals, private filenames or catalog
records. Attribution, loading/failure state and limited-detail disclosure remain
visible. Return to **Map** for bundled offline geometry. A photo-list alternative
is available when map graphics cannot run.

## Inspect and compare

**Duplicates**, **Integrity**, **Storage** and **Sync** start with setup and retain
earlier reports. Reopening a scanned utility can run a read-only background check;
it does not continuously monitor every original or start a copy/backup operation.
History keeps the selected earlier report visible. Offline roots need reconnecting
before new inspections.

In **Duplicates**, choose a **Match mode** to set up your first scan. After
a scan, use **Scan settings** in the header to change your choices.

Duplicates distinguishes exact bytes, property candidates and its declared
normalized static-pixel policy. Normalized pixels require manual review and do
not prove identical files. Keeper suggestions, cached hashes and offline images
cannot authorize removal. Cleanup and quarantine execution remain disabled.

Integrity distinguishes quick checks, bounded deep decodes and recorded checksum
baselines. A checksum mismatch proves a change, not damage. Failed runs offer
explicit retry; establishing a baseline requires acknowledgement. There is no
automatic repair.

**Storage** uses the full width beside the sidebar. Search filenames and folder
paths in the title bar as you type. Select **Filter** to open the right sidebar.
Choose one card per group for file type, camera, last modified date and minimum
size. **Apply filters** updates the results. **Close** or Escape discards edits.
To clear the search and all filters, select **Reset filters** then **Apply filters**.
Search and filters cover loaded files and leave the drive totals unchanged.

Open **Measurement details** to see when the selected report was updated and
its status. The file inspector shows an icon for the selected file's type.
Hover over a relative time in either place to see the local date and time.

One bar shows the full drive containing the inspected folder.
The heading shows used space and total capacity at inspection time. Coloured
segments show disk space reported for scanned file types. **Other used space**
includes files outside the scan and space that cannot be attributed to a type.
**Available** shows the space the drive reported as available. Tiny segments
appear as thin lines. Select a type in the bar or legend to filter the results.
The toolbar below the bar shows the matching file count and size.

In **Map**, tile area reflects logical file size. Double-click a folder heading
to open it, or select the heading and choose **Open folder** in the inspector.
Use **List** to find empty files.

If libraries span drives, use the drive picker or open a folder to see its drive.
New scans include all observed files in the bar, even before you load every row.
Older reports may only break down loaded files. If allocation is unavailable,
the legend labels logical sizes. If drive usage is unavailable, the bar shows
only logical file sizes. Hard links, clones, sparse files and snapshots mean
these values cannot predict how much space deletion would release.

Sync compares the bound base library and a separately chosen destination.
Quick equality is unverified; full-byte comparison has stronger evidence.
Destination-only files are retained. Saved profiles preserve their native
bindings; historical paths grant no new access. Comparison creates no backup.

## Follow and start jobs

Open **Jobs** from the sidebar. The tabs sit directly below the header, sized
to their labels, with a bottom border and no outer padding or introductory copy.
**Current Jobs** shows active background work,
including queued, paused and stopping jobs with their existing controls.
**Past Jobs** shows recent outcomes, details, retry controls and retained recovery
reviews; it replaces the Recent jobs accordion. Empty and connecting states are
shown explicitly.

Open **Details** on a current or past scan and choose **All**, **Skipped** or
**Issues**. A file skipped because of a problem can appear in both filters.
**All** lists each distinct entry once. Changing the filter never starts or
stops a scan. Stillharbour saves up to 200 entries per scan, so the job totals
can be higher than the number shown. Cached thumbnails are counted separately.

Under **Issues**, check the explanation next to each file. An empty file
has 0 bytes, so check that it finished copying. An unsupported image format
can still open in another app. On Windows, the metadata reader first opens
the image as JPEG, PNG or WebP. If it cannot open the image, it cannot
read its tags. A file that opens can still have unreadable camera details
or keywords. These messages alone do not establish that a file is damaged.
For access errors, check the folder permissions and the connection to the
drive before you retry.

Older jobs may say the reason was never recorded. Retry the job and check
the new entry in **Past Jobs** for details. The original job stays in history.

If a finished job has issues, open **Past Jobs → Details** and select
**Retry scan** or **Retry thumbnails**. The detail filters only change what
you see. A retry checks the whole library with its current settings and
reuses unchanged metadata or cached previews. After the retry starts,
**Current Jobs** opens. Check **Past Jobs** for the result when it finishes.

Choose **Generate Thumbnails** in the Jobs header, then choose an online registered
library to start its background thumbnail job. Opening the menu starts nothing;
unavailable libraries are disabled, and failures stay visible. Thumbnail generation
leaves originals read-only. A confirmed start returns the view to Current Jobs.

There is no Back button on this page. Click **Jobs** in the sidebar again to return
to the previous screen with its scroll and selection retained, or choose another
sidebar destination to navigate normally.

## Preview folder structures

**Structure Formatter** opens directly on **Folder structure** with **Year → Month**
selected. It keeps original filenames by default, for example `2026/11/IMG_0421.jpg`.
The preview covers the whole catalog regardless of gallery filters, albums or
photo selections. Date, indexed location, catalog-tag, camera and custom rules propose
paths without creating folders. Prefix icons identify layout choices. Location
uses indexed metadata rather than inventing a trip or online place label.

Under **When capture date is missing**, choose **Use Undated folder** (default),
**Skip photo** or **Custom folder**. For a custom folder, enter one folder name
such as `To sort`. When the rule needs a missing date, the preview proposes
`To sort/IMG_0421.jpg` using the original filename and your stem case choice.
Paths and reserved device names are blocked. Rules that need no date are unaffected.

**Illustrative preview** uses four invented examples. **Preview restructure**
builds the actual paged catalog report. Review global counts, before/after paths,
search, attention and skipped rows. Session presets remember the custom folder
within the open catalog and clear on reload. Durable catalog templates are separate.
Saved custom folder rules are preview-only in selected-photo planning.

**Simulate plan** revalidates the preview and simulates completion. It changes no
files and starts no backup or Sync job. Selected-photo template and destination
reviews, saved drafts and JSON/CSV review exports also grant no execution authority.
Actual copy, rename, move and restructure execution remain disabled.

## Export catalog metadata

Portable catalog export creates a consistent SQLite copy in a separately chosen
folder. It contains catalog organization, not original media, credentials,
schedules or live root permissions. Keep the writable catalog local; placing it
on network/cloud-sync storage is unsupported. General import/open of arbitrary
portable catalogs is not an enabled workflow.

XMP export previews exact new outputs and requires approval. Existing source
sidecars and destination files are not overwritten. Unsupported or ambiguous
packets block export. Changed sources or destinations require a new preview.

## Handle errors and closed capabilities

If the workspace cannot connect at startup, **Reconnect** retries the catalog
connection and any failed settings load. If only settings failed, use **Retry
settings**. Jobs becomes available once the library status has loaded.

Other global errors appear at the bottom of the workspace and remain until
dismissed or cleared. Notifications never replay an operation automatically. If completion could not
be confirmed after a lost catalog reply, reopen and check the result before
repeating an edit. A stopped catalog worker needs reopening, not a catalog reset.

For a macOS Keychain startup error, **Authorize** permits one OS request for the
catalog activation record. macOS may ask for your Mac login password, not a backup
repository password; Stillharbour does not receive it. Trust only builds you
recognize. Unlock a locked login keychain in Keychain Access before retrying.
Do not delete credentials or catalogs to bypass an error.

After a Mac restart, Stillharbour checks the existing catalog even if macOS
changed the disk's device number. If verification fails, the app displays
the error and quits. Keep the catalog, its companion files and any restore
copies together in their original location.

The default build does not execute backup snapshots, restore, schedules or
original-file mutations. Retain sources, catalogs, repository objects and any
staging/history after an interruption. Never force-unlock, repair or delete
unfamiliar files to clear a warning. See [release status](RELEASE_STATUS.md) and
the [preservation contract](PRESERVATION_CONTRACT.md).
