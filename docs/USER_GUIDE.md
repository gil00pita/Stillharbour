# Use Stillharbour

Stillharbour indexes photo folders and stores organization in a local catalog.
Your originals stay in place. A catalog, thumbnail or inspection report is not a
backup of the photographs. Read [format support](FORMAT_SUPPORT.md) and
[release status](RELEASE_STATUS.md) for the build's limits.

## Add a Stillharbour library from another computer

On the welcome screen or in **Settings → Library locations**, choose
**Import existing library**. Select the **outer folder** that contains
`Photos` and the hidden `.stillharbour` folder. Review the location and
choose **Add library**. The library appears in the list immediately.
To index its photos, select it in **Settings → Scan settings** and use
**Save & Rescan**.

This adds the Photos folder where it is. Keep the disk connected. The
original catalog, albums, tags and linked folders stay separate. On a new
computer, the first import uses a fresh local index. Any photos outside
`Photos` need to be available separately and imported as photo folders.
Keep the original computer and backups until you have verified the files.
An older standalone catalog or a portable catalog export cannot be added
through this picker.

## Import from Photos

After creating or importing a library, select **Import** in Photos. In a narrow
window, look for the down arrow over a tray.

- **Folder** opens the folder picker immediately.
- **Camera or device** lets you choose a mounted folder such as DCIM.
  For a phone or unsupported card, first transfer the photos to a new local
  folder using your computer's photo importer. Keep the originals.
- **Server or NAS** lets you choose a mounted folder where supported.
  On Windows, copy to a dedicated local NTFS folder first.
- **Web URL** lets you paste an HTTPS link. Check the address in the native
  prompt before opening it. Download and extract photos outside your libraries,
  then select **Choose downloaded folder**. You can skip opening a link if
  you already have the files.

Review the proposed name, location and scan filters. Select **Save & Start
scanning** to add the folder as a **Read only** library. The files stay in
place. Unplugging or erasing a card can make the originals unavailable.
Import creates no backup. If the folder is already inside a library, rescan
that library instead. See [Import sources](IMPORT_SOURCES.md) for details.

## Create a library

Select **Choose an empty folder**. Use a local disk outside cloud sync folders.
Even hidden entries and empty subfolders count as contents. Leave existing
folders intact and import them after creating the library.

1. **Library** — review scan settings for the new managed Photos folder. Select Year, Year → Month or Year → Month → Day. Choose **Next**
   for optional setup or **Create library** to skip the remaining steps.
2. **Services** — turn on any of the four switches. All start off. **Face
   recognition** groups similar faces on this computer for review in People.
   **Duplicates** checks indexed media and companions for exact matches.
   Neither scan changes originals. **Backup** and **Mobile sync** add setup
   reminders to Activity.
3. **Hostname** — for mobile sync, choose DuckDNS, No-IP or Custom and enter
   a hostname such as `family.duckdns.org`. Leave **HTTPS (443)** selected
   for an address like `https://family.duckdns.org`. Without mobile sync,
   you can leave the hostname blank. **Open DuckDNS** and **Open
   No-IP** take you to the provider. Keep passwords and update keys there.
4. **Review** — check the details and, if you chose Backup, decide whether
   to open Backups on restart or later from Activity. Choose **Create library**
   and confirm the destination. **Back** keeps your draft.

Close and reopen Stillharbour. The chosen folder contains **Photos** and a
hidden `.stillharbour` directory with the database and application data.
Keep them together at the original location. Reconnect the disk before
opening the app. Existing libraries stay in place. If creation fails after
writing starts, retain the partial folder and choose a separate empty one.

Open **Activity → Library setup** to cancel a queued scan or dismiss a
reminder. The scans wait for indexed media, online folders and file discovery
to finish. Each runs once across the library. Once a scan starts, its progress
and controls move to the regular Activity queue. Review matches in **People**
and **Duplicates**. Continue face scanning in batches if offered. In **Backups**,
choose a repository and save a snapshot profile. This clears the backup
reminder. No backup, schedule, pairing or upload starts from setup.

The layout and optional address stay on this computer for the current catalog.
Choose **Add hostname** or **Edit hostname** in **Utilities → Devices** to go
directly to **Settings → Hostname**. Changing provider keeps your entries.
DuckDNS needs a name ending in `.duckdns.org`. Choose **Custom port** for an
HTTPS service such as `https://photos.example.org:8443`. Existing custom
ports stay as saved. **HTTP (80)** displays `http://photos.example.org`.
HTTP is unencrypted and cannot be used for photo sharing or mobile sync.
Choose **Save address** to keep your changes or **Forget address** to clear
the saved address and last DNS result.

A public dynamic DNS record alone does not connect a phone. On your home network,
configure local DNS to resolve the name to the desktop’s private IPv4 address.
Keep router port forwarding off. **Check DNS** asks before sending the name
to the system resolver. It does not check a certificate or contact a phone.
Phone pairing is unavailable. Guests can send individual photos through a shared gallery if you allow uploads.

The circles beside Backup, Folder Sync and Devices show current activity.
Green means a job is active. Grey means idle or unavailable. Hover for status.
A green circle does not certify a recoverable backup.

Additional folders must not overlap registered roots.
Selection authorizes the reviewed scan, not moving or deleting originals.
Use generated disposable folders for development tests.

Use **Photos → Import** or **Settings → Import photo folder** for additional
folders. They start as **Read only**. The new Photos folder starts as **Managed**. Neither registration nor Managed mode authorizes changes to originals.

Settings lets you add folders, change scan scope or reconnect a moved folder
through native identity checks. A different disk at the same path is not
automatically trusted.

**Read only** protects the entire folder tree from changes by Stillharbour
utilities. You can still run scans, review duplicates and edit the catalog.
To change a library to read-only, connect its drive and finish any active
writes first. The change also clears that library as a preferred import
destination. This setting cannot control other applications or the browser.
Keep Stillharbour's catalog and cache outside the folders you add.

In **Settings**, click a saved path such as `E:\2011` under **Library locations**
or **Scan settings** to open the folder in File Explorer on Windows or Finder
on macOS. If the folder is unavailable, check the drive or use **Change
location** to reconnect it. Opening the folder does not start a scan.

When Stillharbour opens, it checks folder entries and file details for changes
made while it was closed. An unchanged folder needs no scan job. New and
modified files appear in scan progress. Stillharbour also checks for missing
files and keeps the last known contents of disconnected folders. Use
**Save & Rescan** to run a full check or apply different filters.

Advanced settings include extensions, hidden files/folders, exclusions, dates and
size limits. Minimum and maximum sizes each contain an amount and unit selector.
New scan defaults include MP4, MOV, AVI, M4V, 3GP and 3G2. Existing libraries
keep their saved extensions. Add any missing extensions in **Settings → Scan
settings** and rescan. For example, `mov` includes both `.mov` and `.MOV` files.
Scan filters do not establish complete backup coverage.

Follow scans and preview preparation in the banner on Photos or in
**Settings → Preview cache**. Select **Show all** when several tasks are
underway. Use Pause, Resume or the square stop button on the task you want.
Select the alert count to open the matching issues over your page. Scan issues
exclude ordinary skips. For thumbnails, you’ll see unavailable previews.
If the task finishes while you’re reading, the details stay open.

Discovery can have no known total. Pause, resume, cancellation and retry use
the actual job state. Offline roots retain earlier observations and available
cached previews.

## Video previews and camera details

A film icon marks videos in the gallery. Open a video to start playback.
Use **Full screen** on the video or its control bar to fill the screen.
Press **Escape** or select **Exit full screen** to return to the viewer.
Opening **Info** or the filmstrip keeps your place. Switching
to another item or closing the viewer stops playback.

Some videos can show a thumbnail even when your device cannot play them.
Stillharbour can prepare frames from compatible H.264 clips in MP4, MOV,
M4V, 3GP and 3G2 files and Motion JPEG clips in AVI files. Older phone
videos can use other codecs and may have no thumbnail. If the original is offline,
reconnect the drive and select **Retry playback**.

If your device can’t play an AVI directly, Stillharbour can show compatible
Motion JPEG clips without sound. On Windows, Stillharbour can also use
the decoders from a 64-bit VLC 3 installation in Program Files to play
other compatible AVI clips and audio inside Stillharbour.

To use a separate window, select **Open with → VLC**. This requires VLC
in Program Files on Windows or Applications on macOS. Stillharbour pauses
its own player when VLC starts. Close that VLC window before opening another
video in VLC.

Select **Info** in the viewer to see available dimensions, codec, duration
and frame rate. The video may still have details even if its preview is
unavailable. For photos, **Info** includes the camera, lens, focal length,
aperture, exposure, ISO and color profile when recorded. Compatible profiles
are converted to sRGB for previews. The embedded profile stays in the original.

On Windows, compatible Canon **.CR2** files up to 32 MiB can display their
embedded JPEG preview and available EXIF details. If a preview is missing
or unsupported, the original stays in the library. This does not develop
the RAW image. Rescan the folder to refresh older metadata.

## Remove a library or clear previews

In **Settings**, select **Remove library** beside the folder. Opening the
review stops that library’s jobs. Check the folder, catalog record count and
cached previews in the dialog. **Cancel** or **Escape** keeps the library.
Stopped jobs stay stopped.

**Remove library and its previews** removes the library from Stillharbour.
Your photos and sidecars stay on disk. Adding the folder again won’t restore
catalog favorites, ratings, tags or scan history. Library change history,
including previous paths, stays in the catalog.

Finish or cancel scans and thumbnail jobs, including paused jobs, before
clearing previews. To keep every library and its notes, choose **Clear preview cache**.
This clears indexed previews across all libraries. Previews regenerate when
you view accessible photos. If cleanup fails, read the message in the dialog,
resolve the problem and select **Review again**.

## Reset Stillharbour

To start again, open **Settings → Danger zone → Review reset**.
Save any guest uploads in **Settings → Desktop sharing → Received photos**.
Shared links end and the temporary inbox is cleared when Stillharbour quits.
Save the recovery information for any backups and export the edits you want
to keep first. This removes the active catalog’s folder list, albums, edits,
people, tags, activity, saved backup profiles and schedules. It also clears
indexed previews and app settings. You cannot undo a reset in the app.

Finish or cancel scans and transfers in **Activity** and resolve any
outstanding recovery work. Type `RESET`, select **Clear all app data**,
then check the folder and item counts in the system prompt. You can still
choose **Cancel**. After confirmation, Stillharbour quits. Open it again
to set up a library. If cleanup was interrupted, read the error and check
what remains before trying again.

Photos, sidecars, exports, backup repositories, OS credentials and retained
recovery copies stay in place. The empty catalog and hidden library folder
can remain on disk. This reset does not securely erase a drive. To use your
existing photos again, create a library in an empty folder and import your
existing **Photos** folder.

## Browse and select photos

Use **Photos** for the chronological canvas and **Folders** for indexed immediate
children. **Filter** sits beside the search box and **Import** is at the far
right. The sliders button opens a compact **Display options** menu with
Timeline, Uniform grid, Text list,
thumbnail size and grid fit. **Apply display** commits a draft; Cancel, Close and
Escape discard it. Text list mounts no photo previews.

Photos shows cached thumbnails as they become available, even while the
rest of the page is loading. For larger tiles, the current thumbnail stays
visible while a sharper version loads. Scrolling uses cached images.
Missing previews load when you stop.
Older, smaller thumbnails can still appear when the original is offline.
To prepare larger thumbnails for an existing library in advance, connect
the drive and choose **Settings → Preview cache → Generate Thumbnails**. You can keep your
current cache.

The number beside **Photos** counts photos and videos matching the current
search and filters. The gallery and count update while **Filters** is open.
Typing and dragging the size slider update results after a short pause.
Close with the X or Escape to keep your changes.

The **Filter** icon shows how many filters are active. Filters work
independently of display choices. Search accepts filenames and full
dates as `DD-MM-YYYY` or `YYYY-MM-DD`, using the catalog's capture-date policy and
existing fallback. Other active constraints still apply.

Active filters appear beside **Reset filters** at the bottom of the panel.
Choose the X on a chip to remove that filter. **Reset filters** clears
the search and filters and restores the default sort order. For library
availability and folder locations, open **Settings → Library locations**.

### Review one photo’s metadata

In **Filter**, choose **Metadata issue**. Combine it with folder, dates,
camera make or model, extension or search. Missing location, capture date,
camera, creator and copyright refer to fields the scanner checked. **Missing
keywords or tags** means the photo has no catalog tags. Dates used to sort
files can come from the filesystem even when the capture date is missing.

**Invalid date or coordinates** flags a recorded date the scanner could not
interpret or unusable coordinates. **Unknown or incomplete metadata** includes
failed or partial reads and older scans that did not check attribution.
Rescan an available folder to refresh older observations. Stillharbour
doesn't try to decide which of two different dates is correct.

Open a result to see **Info**. When browsing other photos, select **Info**
to open the same editor. The panel keeps its scroll position between photos.
Compare the recorded values with the editable catalog corrections. Only enter
values you know. Enter local capture time without a time zone and specify
both latitude and longitude in decimal degrees. **Add a person** adds a name
to the photo’s tags. Use **People** to identify a face. **Edit albums** lets
you create an album or add or remove this photo from an existing album.

Choose **Save metadata** before switching photos. You return to your results
with the same filters. A photo drops out when it stops matching. To reverse
a correction, clear that field or choose **Restore recorded values**, then
save. Edit tags and album membership separately to reverse those changes.
Original files and sidecars stay unchanged, including for RAW files.
Other apps won't see your catalog edits.

### File size and dates

On the **File size** slider, drag the left handle
for the minimum and the right handle for the maximum. Move either handle to
its outer edge to remove that limit. The slider uses finer steps for small
files. Choose **KB**, **MB** or **GB** to change the scale while keeping
the same limits. Each unit is 1,000 times the preceding unit.

Click **From date** or **Through date** to open a calendar.
Select the month heading to choose a month or year. You can also type
`YYYY-MM-DD` or press Down Arrow in the field to open the calendar.
Leave either field blank for an open-ended range. While a date is incomplete
or the range is reversed, the previous valid dates stay in effect.
Escape closes the calendar first.

Click **Tag** to see the five most-used tags in the catalog. Start typing
to narrow the suggestions. Each number counts photos and videos with that
tag, including missing files. Choose a suggestion with a click or the arrow
keys and Enter. Escape closes the suggestions.

You can also type one exact tag name and press Enter or leave the field
to turn it into a chip. Choose the X on the chip to remove it or enter a
different tag. Manual entry works even if suggestions are unavailable.

Under **Minimum rating**, select a star to include photos with that rating
or higher. For example, four stars includes four- and five-star photos.
Choose **Clear** to include all ratings again.

Under **Review flag**, choose **All photos**, **Rejected only** or **Not
rejected**. Use the switches below to show only favorites, include tag
descendants or include missing files.

Under **Library & sorting**, select one **Library** card and one **Sort**
card. Each library shows its file count. Changing libraries clears the
folder field. Choose **All libraries** to search across the catalog.

Inside an album, **Reset filters** keeps you in that album. In a collection
from tags, the source tag stays fixed.

In Photos, when a search finds no matches, **Clear search** removes the text and returns
focus to the search box. Your other filters stay in place. **Review filters**
opens the same panel as the Filter button. Escape closes place suggestions
without erasing the search text. For an empty library after a completed scan,
**Review scan settings** opens Settings without starting another scan.

In **Folders**, search by library name from the library list or by filename
inside a folder. When there are no matches, **Clear search** keeps the current
location. Back retraces your steps. Up and the folder path appear inside a
library. Paging controls appear only when another page is available.

Hover or focus a thumbnail to reveal its checkbox and favourite heart. The heart
fills only after the catalog confirms the save. Choose **Select** to reveal the
bottom toolbar. Choose up to 500 photos individually or use **Select all**
to select every matching photo and video, including those outside the current
page. You can also expand an existing selection with **Select all**.
The toolbar shows the count and **All matching results**. Changing filters
clears the selection. **Done selecting** clears it and returns to browsing.
Right-click or press Shift+F10 on a focused photo for **Select** and
**Add to album**. Group selection covers displayed members.
Choose **Add tags** to edit tags for the selection. **Hide tags** keeps your
draft while you use the other actions. Saving adds tags to existing catalog
tags and leaves originals and sidecars unchanged.

## Choose a theme

Open **Settings** and choose **System**, **Light** or **Dark** under **Theme**.
**System** is the default and follows changes to your computer’s appearance,
even while Stillharbour is open. Choose **Light** or **Dark** to keep a fixed
theme. Your choice takes effect immediately and is saved on this device.

## View and annotate

The top bar shows the filename. Choose **Full screen** to fill the display.
A brief reminder shows how to return to the window. Press **Esc** to exit
full screen or choose **Close** to return to the gallery. If a menu is open,
the first **Esc** closes it. The viewer uses the original when
available and labels a cached preview or an unavailable photo.

In the bottom bar, **Filmstrip** shows or hides nearby thumbnails.
**Play slideshow** advances every four seconds in the current results and
stops at the end or on a video. The format, dimensions and size are alongside
Play. **Info** opens photo details in a scrolling panel on the right, even in
a narrow window. **Recognize text** replaces that panel with selectable text
found locally in the preview. Results clear when you change photos.

**Open with** sends a temporary PNG preview to another app. Choose **Save As**
there to keep edits. Stillharbour allows up to 12 external copies per session.
In **More options** (…), choose **Print**, **Share**, **Edit Image** or
**Set as…** for the desktop background or Windows lock screen. These actions
use the preview at the resolution shown in the menu. Sharing and system
picture changes depend on device support. macOS keeps a copy of an applied
desktop background in Stillharbour’s application data. **Copy file name** and
**Copy file path** use the original catalog entry. **Delete** is disabled
to protect originals.

When comparing photos, hover over a shortened filename to see the full name.
The line below shows the catalog status and whether the original library is
online. Visual comparison alone cannot confirm that files are identical.

Use **Rotate left** or **Rotate right** in the bottom bar to turn the photo
90° and fit it to the window. Each click saves the orientation in the local
catalog. Use the opposite button to undo a turn. The viewer, minimap and
gallery thumbnails show the saved orientation, including after reopening.

In **Read only** folders, the original and its sidecars stay unchanged.
**Managed** folders also save rotations only in the catalog while original
file editing is disabled. Other apps will still see the file's original
orientation. If a save fails, reopen the photo to check its saved orientation.
If the source changes, Stillharbour retains the previous rotation in the
catalog and shows the new version without applying that rotation.

Select the zoom percentage for presets or **Fit to canvas**. The percentage
reflects the pixels of the image currently displayed. The zoom slider and buttons adapt to the photo and window size. Larger photos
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
preference saving remains unavailable. On Windows, application defaults
are read-only. You can still change the theme, adjust Display in Photos
and edit scan settings for individual libraries.

Zoom in to show a minimap in the lower right. The outline tracks the visible
part of the photo. Click a spot or drag the outline to pan. With the minimap
focused, use the arrow keys to pan or Enter to centre the photo. **Fit image**
shows the whole photo and hides the minimap.

Favourites, ratings, tags, captions and reject flags save to the catalog, without
rewriting originals or source sidecars. Save caption/review drafts explicitly;
unsaved bounded session drafts do not survive app closure or catalog switching.

Open **Catalog** and **Saved plans** from the **Albums / Tags** header. Catalog
provides reviewed tag changes, retained undo history and observed-keyword import.
Use **Albums & searches**, **Tag categories** or **Export** to jump to a section.
Existing collection and category lists appear once you have entries to choose.
An edit made against an older catalog version needs a fresh review.

## Share photos from this computer

Use **Share photo** at the top of the viewer (also under **More options →
Share link**), **Share link** on a selection, or **Share album** in an open
album. **Share image file** sends a single preview to the system share sheet.
The viewer turns off the right-click menu, whose image address (such as
`original.localhost/…`) only works inside the app and cannot be shared.

Choose **Create link**, then **Copy link** or **Share gallery link** where
available. The result shows only the link to send, plus the passcode if you
asked for a generated one. Each published photo, selection or album gets a
separate address.
Send the entire address, including the part after `#`. The desktop app address
(`http://127.0.0.1:1420/` during development) cannot open a guest gallery.

The first warning explains that anyone with the link and required passcode
can view and forward it. Recipients can save copies or take screenshots.
Select **Don’t show again** and **Continue** to skip this warning for this
library on this computer. Cancel leaves it enabled. Restore it with
**Settings → Desktop sharing → Show sharing warning again**.

Review up to 100 available photos, give the gallery a title and choose a
time limit. Album sharing includes the whole album even when filters hide
some photos. If previews are unavailable, open those photos first. Select
photos separately to exclude videos or unavailable items. Only the reviewed
previews are included. They may be smaller than the originals. Later additions
and changes stay private.

Choose 24 hours, seven days, thirty days, **Number of hours or days…** or
**Choose a date**. A number of hours or days counts from when you create the
link, up to one year. A chosen date ends at 11:59 pm in your time zone.
Guests see the time remaining and their
local expiry time. Use **Set a password** to choose your own, or require a
generated passcode. Send the secret separately. Stillharbour cannot show a
custom password again.

Guests can view the reviewed photos in a browser without installing the app.
**Downloader: allow downloads** adds **Download photo** to the full photo
viewer. Turning it off cannot prevent screenshots or saving displayed pixels.
**Provider: allow photo uploads** lets guests choose **Add photos** on a phone or
computer. They can send JPEG or PNG files up to 8 MiB and 20 megapixels.
The desktop keeps only JPEG copies up to 4096 pixels on the long edge
and drops embedded metadata. Other guests never see the uploads.

Open **Settings → Desktop sharing → Received photos** and choose **Refresh uploads**.
Use **Open copy**, then **Save As** in your photo app to keep a photo.
Save before quitting or switching catalogs. This temporary inbox holds
up to 24 photos and 48 MiB across all galleries. Revoking or expiring a link
doesn't remove received photos. **Discard upload** removes a received copy.
The inbox never adds files to the photo library automatically.

**Create link** requires a saved address in **Settings → Hostname** and a
[configured HTTPS proxy](DEVELOPMENT.md#desktop-sharing) on this computer.
For a link such as `https://photos.example.org/s/…`, choose **HTTPS (443)**.
Set **Local proxy port** to the port your reverse proxy forwards to on this
computer. For example, enter `8132` to forward gallery requests under `/s/`
to `http://127.0.0.1:8132`. Preserve the path and original Host header.
The default local port is `47831`. Saving does not configure the proxy or
firewall. Stillharbour listens when you create a link or enable browser login.
Before switching ports, turn off the web server and revoke existing links in
**Shared** or let them expire.

Use **Copy link** to send the entire gallery address, including the part after
`#`. A gallery link works independently of the Web server switch. If it opens
the desktop interface, check that the proxy forwards the full `/s/` path to
the local target in Settings. A development server cannot serve the photos.

Check the link on the intended network before sending it. Leave Stillharbour
running and the computer awake and online. Closing the app ends all links
even before their time limit, although **Shared** keeps a record of them.
Changing the saved address does not revoke a link.

## Sign in from a browser on this computer or your private network

**Settings → Web server** lets anyone with the login password browse cached
previews from the whole current library, including video stills. For a
selection of photos, use a guest link instead. Browser access is read-only.
The standalone browser page follows the Photos page's header, grid and color
style, while adapting to the browser's light or dark appearance.
Photos without a cached preview show **Preview unavailable**. Open those
photos on the desktop and revisit the page to try again.

1. On this computer, go straight to **Settings → Web server**. For access
   from other devices, first save an HTTPS address in **Settings → Hostname**
   and set up the [private HTTPS proxy](DEVELOPMENT.md#desktop-sharing)
   for `/` and `/online/*`. Saving the address does not arrange DNS, a
   certificate or a proxy. Keep public port forwarding off.
2. Under **Login password**, enter and confirm a unique password of at least
   12 characters and at most 128 bytes. Choose **Set password**. Keep your DNS
   provider password separate.
3. Turn on **Enable web server** and choose **Copy local URL** on this
   computer or **Copy login URL** for your private network. Open the copied
   address in a browser and sign in. Keep Stillharbour running. A login lasts
   up to 30 minutes. **Sign out** ends that browser session.

If `http://127.0.0.1:47831/` refuses the connection, check the switch and
copy the current local URL. It uses the local port you selected and works
only on the computer running Stillharbour. Saving a password alone leaves
the server off.

**Change password** and turning the server off both sign out all browsers.
Guest links continue to work. Already viewed pixels may have been saved by
the recipient. The password stays set while the desktop app runs, even with
login off. Quitting or switching catalogs clears it and turns login off.

## Manage shared photos and albums

Open **Shared** in the sidebar to see what you have shared from this catalog.
Each entry shows the album or photo name, gallery title, expiry and guest
permissions. **Review photos** shows the exact selection at publication, even if
the album has changed. An active entry also shows its link, and you can see a
generated passcode here.

Each entry reads **Not accessed yet** or **Accessed N times** with the last
access time. A count is one successful opening of the gallery, including a
page reload. Wrong passwords, single photo requests and the open page's own
periodic checks are not counted. It does not identify who opened the link or
count separate people. Choose **Refresh** to update the counts.

- Choose **Extend expiry**, then **Choosing a date** or **Adding hours or
  days** (added to the current expiry), within one year, and choose
  **Save new date**. Recipients keep the same address, password and permissions.
  Open galleries check for updates every minute and when they return to view.
- Choose **Delete share** and **Confirm deletion** to stop new requests for
  that link. Your photos, albums, other links and received uploads stay intact.
  Copies already saved by guests cannot be recalled.

The list and its access counts stay saved after you close Stillharbour. Expired
links, and links from before the last restart, show **Link ended**. Their
addresses no longer work and cannot be revived or extended. To share again,
create a new link from the photo or album. Choose **Remove from list** to discard
a record. Deleting an active share removes its record too. The list keeps at
least every active link and up to 50 entries, dropping the oldest ended ones.

Restoring a catalog backup or resetting app data clears the list. It is not
included in catalog backups. Titles, album names, file names and small
thumbnails are saved unencrypted in the app data folder. Link addresses,
passcodes and passwords are not saved.

## Organize albums

**Albums / Tags** shows custom albums and tag-derived collections together.
When space is tight, **Catalog** and **Saved plans** show just their icons.
In the narrowest layout, use the plus button for **New album**. Hover over
an icon to see its name.
**From tags** marks collections gathered from observed photo tags. A photo can
belong to several albums; membership never moves it.

Choose **New album** and enter a unique name. Search for photos and select
each thumbnail or its checkbox. Review the count and choose **Create album**.
Empty albums are allowed. In a custom album, **Add photos** adds up to 500 selected
members per save and retains existing members. Picker checkboxes stay visible
even when no photo is selected. Tag-derived albums follow their tags rather than
manual membership.

## Find people in photos

Open **Utilities → People**. If you have one folder, its name and item count
appear above **Scan photos**. With several folders, choose **All library folders**
or a single folder. Select **Scan photos** to look for similar faces on this device.
It uses photo previews, including available cached previews of offline photos.
Videos are skipped. The progress bar counts library items checked, including
videos. **Cancel scan** stops the search and keeps the groups found so far.

Choose **Pause scan** on People to finish the current photo and pause. Use
**Resume scan** to continue when the queue allows.

People saves suggested face positions and groups in this catalog. Full
catalog copies include these results. No extra portrait images or recognition
vectors are saved. After a library scan, select **Scan changes** to check
new or modified photos. Unchanged photos, including those without faces,
are skipped. A rotation or matcher update can also make a photo eligible.
Select **Rescan all** to check every eligible photo in the current scope again.

**Face scan queued** means People will start automatically when its turn
comes. You can leave People while waiting. Open **Activity** to pause the
request or move it ahead of another waiting task. **Cancel scan** in People
cancels only the face scan. A file scan requested during face matching can
also wait in the queue.

While browsing other pages, open **Activity** to check the selected folders,
items checked, photos scanned and skipped items. To stop only the face
scan, open its **Details** and choose **Cancel face scan**. Activity shows
the latest face scan result until you start another one, switch catalogs
or reload the window.

You can switch to Photos or any other page while the scan waits or runs. Return
to **People** to see the latest matches or the finished results. If you
were reviewing a group, your selection and draft name are still there.
New matches stay unchecked.

Use the checkbox on a portrait to select it. Select several portraits
across pages and choose **Merge people**. Review the photos, deselect
incorrect matches, enter one name and confirm the proposed replacements.
Only one face per photo can have that name. Page controls sit below each grid.

Choose **Hide person** on a portrait’s review page or hide the checked groups
together. Open **Hidden** and choose **Show in People** to bring a group back.
Hiding affects People on this computer only. It leaves photos, tags and
albums unchanged. It remembers the positions you hid in these photo versions.
New photos, rotations or changed detections can still appear for review.

If the window reloads during a scan, reopen **People** and choose **Resume
scan**. Stillharbour rebuilds the face previews and continues after the last
checked item. This works while the same desktop process and catalog remain
open. Closing the app ends the running scan. When you reopen People,
completed matches return from the catalog. A reload clears draft names and selections.
If the library order has changed, discard the interrupted scan and start again.

1. Open **Person 1**, **Person 2** or another portrait. You can work while the
   scan continues. New matches arrive unchecked during review. After saving
   a name, choose **Unnamed** to see the groups left to review, **Named**
   to see confirmed groups or **All** to return to the whole batch.
2. Check each match. Switch between **Show photos** and **Show faces** to see
   the setting or the face crop. The outline in **Show photos** marks the
   face under review. Click a wrong match to deselect it. **Back to people**
   at the top left returns to the list.
3. If another portrait shows the same person, choose **Merge people** and
   pick it. An unnamed group adds faces to review. A named group fills in
   its name. Select at most one face per photo for each person.
4. Type a name or choose an existing tag in the panel beside the photos
   (above them in narrow windows). Check the count across all pages,
   then choose **Tag** or **Merge**. Check the name and photo count and
   choose **Confirm** to save or **Cancel** to keep editing. Unchecked
   matches stay available.
5. To correct a name, open the named group and select the affected photos.
   Enter a new name and choose **Replace** or choose **Remove person** to
   clear the name. Confirm the change. The faces return to review when you remove their tag.
   For an older tag without a position, select one face and use **Existing
   tag on this photo** to replace or remove it. To link the existing name,
   leave **Add a name** selected and enter the same name, then confirm.

For example, confirm Alex on the left face and Sam on the right. The photo
appears under both names in **Albums / Tags** and in tag searches. When
you open the photo, each confirmed name appears below its face, or above
it if space is tight. A tag without a saved face position has no label.

Choose **More options → Hide face names** for a clear view. Select
**Show face names** to bring them back. Names are visible again the next
time you open the viewer. **Info → Show face positions** shows numbered outlines
and the full names. Both views follow photo rotation without running a scan.
Use distinct labels for people who share a name.

Use **People** to correct a name and keep its position. Removing or renaming
the tag elsewhere clears its link. Adding the tag back won’t recreate the
link. A change to the source file's revision clears the old positions too.
Originals and sidecars stay unchanged. Full catalog copies include saved
positions. Metadata exports can include names as tags.

When you open an older catalog, Stillharbour keeps a pre-migration copy
before upgrading it to schema 21. Older builds cannot open the upgraded
catalog. The copy only contains changes made before the upgrade.

Small or obscured faces can be missed and similar people can be grouped
together. The matcher considers up to 16 faces per photo. Check skipped
photos and omitted faces in the results. If a photo changed, rescan before
tagging. For large scans, review each batch before choosing **Scan next batch**.
Each batch replaces the current view. **Clear results** removes saved
matches in the selected scope and keeps your confirmed names and tags.
A later scan shows saved names when the face
positions match clearly on the same photo. Missed faces still have their
saved positions in Photo details. Similar faces in other photos need your
confirmation.

## Explore locations

**Map** opens a bundled offline world overview. Local city/country search works
without online geocoding. City filters mean within 25 km of the listed center;
country boundaries are approximate. Only indexed GPS can match. Missing GPS is
different from valid zero coordinates. Old observations may require an explicit
rescan to acquire previously unextracted GPS.

Use **+** and **−** to zoom or **Whole world** to return to the overview.
During a scan, each map area keeps its first indexed matching photo while the
count updates. Newly populated areas get their own thumbnail. Changing filters
or zoom, or losing the original match, can change the photo shown. A selected
photo strip stays visible while the same view refreshes. Its actions become
available again when the updated photos match the map.

Select a marker or explicitly request
photos to load the photo strip. **Show in photos** transfers the chosen map scope
to Photos, where its tag can be removed independently of filename/date filters.
Ordinary sidebar Photos navigation clears a previous map handoff.

**Satellite** explicitly loads NASA GIBS overview imagery over the internet. It
sends viewed tile areas to NASA, not your originals, private filenames or catalog
records. Attribution, loading/failure state and limited-detail disclosure remain
visible. Return to **Map** for bundled offline geometry. A photo-list alternative
is available when map graphics cannot run.

Map uses the last locations saved in the catalog, including for offline photos.
If a refresh fails, **Retry photos** requests current results. **Retry previews**
reloads thumbnails. For photos with missing, unread or invalid coordinates,
choose **No usable location** in Filters.

## Inspect and compare

**Duplicates**, **Integrity**, **Storage** and **Folder Sync** start with setup and retain
earlier reports. Reopening a scanned utility can run a read-only background check;
it does not continuously monitor every original or start a copy/backup operation.
History keeps the selected earlier report visible. Offline roots need reconnecting
before new inspections.

Select libraries and a **File scope** in Duplicates, Integrity or Storage.
With several libraries, **Select all** and **Clear selection** change the
whole list. Each folder shows its indexed file count and availability.
**What gets scanned** explains exclusions. If the scan button is disabled,
check the message beside it.

- For **Duplicates**, choose a **Match mode** and algorithm, then **Find duplicates**.
  **File properties** also shows the candidate rules.
- For **Integrity**, select the check. Recording new checksum baselines requires
  acknowledgement.
- For **Storage**, select **Measure storage** to open the map.

Open **Backup** in Utilities to see the availability of library
locations. An online location alone tells you nothing about which files have
backups. **Devices** explains why phone pairing is unavailable in this build.
Opening Overview or Devices starts no scan or transfer.

Once you have a report in Duplicates, Integrity or Folder Sync, use **Scan settings**
and **Results** above the report to jump between them. The underline follows
the section as you scroll. Changing scan settings doesn’t start a scan.
In Storage, use **Scan settings** to review or change a measurement.

In **Folder Sync**, choose a destination, check the comparison method and select
**Compare**. Saving the folder pair as a profile is optional. **Saved comparison**
appears when a profile is available. The shared **Application I/O budget**
is below the comparison controls. Select **Custom** to enter a byte limit, then choose **Apply shared budget**. In **Backups**, choose **New snapshot profile**
to go to the profile name. Local catalog recovery remains available separately
when eligible.

Duplicates distinguishes exact bytes, property candidates and its declared
normalized static-pixel policy. Normalized pixels require manual review and do
not prove identical files. Keeper suggestions, cached hashes and offline images
cannot authorize removal. Cleanup and quarantine execution remain disabled.

Integrity distinguishes quick checks, bounded deep decodes and recorded checksum
baselines. A checksum mismatch proves a change, not damage. Failed runs offer
explicit retry; establishing a baseline requires acknowledgement. There is no
automatic repair. Keep a changed file and compare it with a separate backup.
For offline files, reconnect the library and run the check again.

**Storage** uses the full width beside the sidebar. Search filenames and folder
paths in the title bar as you type. Select **Filter** to open the right sidebar.
Choose one card per group for file type, camera, last modified date and minimum
size. **Apply filters** updates the results. **Close** or Escape discards edits.
To clear the search and all filters, select **Reset filters** then **Apply filters**.
Search and filters cover loaded files and leave the drive totals unchanged.

Open **Scan settings** to see when the selected report was updated and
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

Folder Sync compares the bound base library and a separately chosen destination.
Quick equality is unverified; full-byte comparison has stronger evidence.
Destination-only files are retained. Saved profiles preserve their native
bindings; historical paths grant no new access. Comparison creates no backup.

## Review a backup or interrupted transfer

Under **Backup**, use **Backups** for encrypted snapshot profiles and
**Restore** to review saved versions or a retained catalog. Snapshot and
restore execution remain disabled in the default build. Keep the repository password separately.
An upload alone cannot tell you whether you can restore a file. Check a
restored copy against the original. **Inspect existing snapshot** checks an
interrupted backup without starting it again. Leave the ID blank to use the
job’s recorded snapshot, or enter the full 64-character ID to identify one.

In **Folder Sync**, use **Inspect recovery** to review an interrupted copy before
continuing. A backup of an existing destination file alone cannot authorize
replacement. The exact version and its required metadata must be recoverable
independently.

Restoring a snapshot writes to a new location. Switching catalogs is separate.
Keep Stillharbour open during preparation. After preparation succeeds or
Stillharbour reports it could not confirm the result, close and reopen the
app to check the switch.

## Follow activity and find previous tasks

You can follow and cancel an inspection directly in Duplicates, Integrity
or Storage, even while viewing an older report. In **Folder Sync**, use **Cancel comparison** beside the live progress. Find
earlier reports in the tool’s **Scan history**.

Open **Activity** at the bottom of the sidebar to check work across the
library without leaving your page. Its badge counts running, queued, paused
and stopping tasks, including face scans. The badge disappears at zero.
Folder Sync comparisons have their own history and do not contribute to the badge.

The **Activity queue** runs one task at a time across file scans, thumbnail
generation, face scans, and checks in Duplicates, Integrity and Storage.
Waiting tasks start automatically in the order shown. Use **Move up in queue**
or **Move down in queue** to change the order. The current task keeps running.

Choose **Pause** on a running or waiting task. If you see **Pausing…**,
Stillharbour is finishing the current step. Once paused, the next ready task
can start. **Resume** makes the task eligible again at its position. You can
move paused tasks too. Initial previews need the file scan to finish. If you
pause an inspection, other inspections wait for it to finish or be canceled.

Priority and pauses apply to this session. Closing the app ends the queue.
Check Activity and People for available recovery options when you reopen it.

The drawer lists unfinished work first. Recent outcomes follow, grouped by
the day each task started, newest first. Open **Details** for saved issues,
supported retries and recovery reviews. **Library changes** shows observed
changes after the first completed scan. Press Escape, click outside the
drawer or use **Close activity** to return to your work.

If a scan or thumbnail worker is no longer available, the next status refresh
moves its job to **Activity** as interrupted. Saved counts, issues and previews
remain available. Open **Details** there to retry. Canceling a job that has just
finished keeps its recorded outcome and refreshes the list.

Each scan and thumbnail card shows the action or result in its title and
the library name below the progress bar. The first time you add a library,
you may see **Indexing files** above **Thumbnail generation queued**.
The queued card omits the row of counts while they are all zero. The bar
starts showing progress when thumbnail preparation begins. Running jobs
always appear before queued jobs.

Dots beside a title mean the job reports that it’s running. They cycle even
when a large job stays at the same percentage. Check the file counts for
progress. If you use reduced motion, the dots stay still.

On Windows, indexing reads each supported photo for its content fingerprint,
dimensions and embedded details. Thumbnail generation decodes the image
pixels separately. If a photo has readable details but damaged pixels, you
can still see its details and find the preview error in the thumbnail job.

Choose **Pause** or **Resume** directly on a queue card. Open **Details**
for **Cancel scan**, **Cancel thumbnails** or the corresponding task’s
cancel action. **Hide details** closes the card without interrupting the job.
You can keep several cards open while following their progress.

While indexing, the job name and estimated time remaining appear above the
progress bar. The library name, processed count and percentage appear below
it. The next row breaks down the results. For thumbnails, the processed
count includes generated, cached and unavailable previews.
Stillharbour waits for a file count and a sample of indexing speed before
estimating. Paused time is excluded. The estimate can change as different
files are processed. If the scan reaches the initial count and is still
running, wait for its final status. Thumbnail preparation has its own estimate.
Both jobs show longer waits in hours and minutes, such as “About 5 hours and
55 minutes remaining”. For shorter waits, you’ll see minutes or “Less than
a minute remaining”.

Open **Details** on a current or past scan and choose **All**, **Skipped** or
**Issues**. The results or an empty message appear below the filter.
A file skipped because of a problem can appear in both filters.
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
the new entry in **Activity** for details. The original job stays in history.

If a finished job has issues, open **Activity → Details** and select
**Retry scan** or **Retry thumbnails**. The detail filters only change what
you see. A retry checks the whole library with its current settings and
reuses unchanged metadata or cached previews. After a successful refresh,
Activity returns to the top and shows the new task or its result.

Choose **Settings → Preview cache → Generate Thumbnails**, then select
an online library. Opening the menu starts nothing. Unavailable libraries
are disabled. Check progress in Settings or Photos. Originals stay read-only.

## Preview folder structures

Open **Settings → Structure Formatter**. The initial layout comes from setup.
Older catalogs without a preference start with **Year → Month** and original
filenames. **Save structure** validates and remembers the rules on this device.
**Discard changes** restores the last saved rules. Finish or cancel a preview
and save or discard edits before leaving this page. Neither action moves files.
The preview covers the whole catalog regardless of gallery filters, albums or
photo selections. Date, indexed location, catalog-tag, camera and custom rules propose
paths without creating folders. Prefix icons identify layout choices. Location
uses indexed metadata rather than inventing a trip or online place label.

Under **When capture date is missing**, choose **Use Undated folder** (default),
**Skip photo** or **Custom folder**. For a custom folder, enter one folder name
such as `To sort`. When the rule needs a missing date, the preview proposes
`To sort/IMG_0421.jpg` using the original filename and your stem case choice.
Paths and reserved device names are blocked. Rules that need no date are unaffected.

Select a layout type to see its folder patterns and example paths. In a
narrow window the layout types move above the patterns. **Path template** and
**Saved templates** are below the naming options. Choose **Preview restructure**
to see the proposed paths for your catalog. Review global counts, before/after paths,
search, attention and skipped rows. Session presets remember the custom folder
within the open catalog and clear on reload. Durable catalog templates are separate.
Saved custom folder rules are preview-only in selected-photo planning.

**Simulate plan** revalidates the preview and simulates completion. It changes no
files and starts no backup or Folder Sync job. Selected-photo template and destination
reviews, saved drafts and JSON/CSV review exports also grant no execution authority.
Actual copy, rename, move and restructure execution remain disabled.

## Export catalog metadata

For selected media, choose **Add to album** in the batch actions to open
Catalog, then **Export**. Opening the export section starts no file operation.

Portable catalog export creates a consistent SQLite copy in a separately chosen
folder. It includes corrections and their history, which can contain private
locations, names and attribution. It excludes original media, credentials,
schedules or live root permissions. Keep the writable catalog local; placing it
on network/cloud-sync storage is unsupported. General import/open of arbitrary
portable catalogs is not an enabled workflow.

XMP export previews exact new outputs and requires approval. Existing source
sidecars and destination files are not overwritten. Unsupported or ambiguous
packets block export. Changed sources or destinations require a new preview.

## Handle errors and closed capabilities

The first launch after an update can take longer while Stillharbour saves
and checks a copy of your catalog before upgrading it. If the app reports
that the snapshot stopped making progress, close any other apps using the
catalog and reopen Stillharbour. Leave the catalog, its companion files
and all restore copies and candidates in place.

If the workspace cannot connect at startup, **Reconnect** retries the catalog
connection and any failed settings load. If only settings failed, use **Retry
settings**. Activity becomes available once the library status has loaded.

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
