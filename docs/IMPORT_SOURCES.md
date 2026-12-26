# Import sources in Stillharbour

Create a new library in an empty local folder or use **Import existing
library** on the welcome screen or in Settings. Existing library import
adds the chosen library's Photos folder in place and waits for an explicit
scan. It leaves its database and any linked external folders alone.
See [the transfer instructions](USER_GUIDE.md#add-a-stillharbour-library-from-another-computer).

For ordinary photo folders, use
**Settings → Import photo folder** for a folder or **Photos → Import** for
all source choices. Imported data stays outside the new Photos folder.

The **Import** button in Photos adds a folder to the open catalog in place.
Stillharbour reads the folder after review. It never copies the selection into
the current library. Keep the source available and maintain a separate backup.

## Which choices come first

This ordering follows workflows documented by established photo applications.
It is a product recommendation, with no usage or market share estimates.

1. **Folder** takes one click to reach the native picker. Local and external
   disks cover existing collections. [Lightroom Classic](https://helpx.adobe.com/si/lightroom-classic/how-to/import-photos.html)
   distinguishes adding existing files in place from copying them.
2. **Camera or device** covers photo folders on mounted media, including DCIM.
   [Apple Photos](https://support.apple.com/en-ie/guide/photos/pht6c803201/12.0/mac/27)
   and [digiKam](https://docs.digikam.org/en/import_tools/import_overview.html)
   document camera and card imports. Prefer a permanent local copy for media
   that will be unplugged, erased or reused. For a phone, use the operating
   system's importer first and leave the originals on the phone.
3. **Server or NAS** covers folders already available in the operating system.
   [digiKam](https://docs.digikam.org/en/import_tools/import_overview.html)
   includes remote storage among its import sources. Use a separate local copy
   when native identity checks cannot validate the mount. Windows requires
   local NTFS. A mapped drive letter alone does not establish local identity.
4. **Web URL** opens a reviewed HTTPS link in the system browser. Use the
   provider's download controls, such as those for [iCloud Photos](https://support.apple.com/en-gb/111762)
   or [Google Photos](https://support.google.com/photos/answer/7652919?hl=en&co=GENIE.Platform%3DDesktop).
   Save to a dedicated new folder outside existing libraries, extract archives
   there and choose the folder. Check the provider's export settings if you
   need originals, metadata, edits or paired assets.

## Limits and next steps

All four choices converge on native folder selection, a name, scan filters
and explicit approval with **Read only** locked on. Canceling the picker
or opening a browser does not register anything. For photos already under
an indexed root, rescan that library. Existing roots cannot overlap.
See [format and platform limits](FORMAT_SUPPORT.md).

The next useful improvement is a reviewed **Copy into a managed library**
option for cards and downloaded files. Require explicit destination approval,
a complete bundle inventory, conflict review, restart recovery and verification
before claiming a safe copy. Never clear a card as a side effect. Keep direct
device protocols, server credentials, network transfers and provider sign-in
outside this flow until separately tested. [Phone backup](MOBILE_BACKUP_PLAN.md)
has a separate pairing and receipt design.
