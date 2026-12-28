# 0112 — Reset active app data

Accepted for the development build on 2026-12-28.

## Context

Clearing the preview cache or forgetting one folder leaves the rest of the
catalog intact. A fresh start also needs to remove annotations, schedules,
preferences and the selection of the active library. A catalog can live
inside a hidden folder beside the user's photos. A recursive directory
removal could destroy originals, recovery material or unrecognized files.

## Decision

Use a typed request with the active catalog ID, revision and exact phrase.
Only the main window can request it. The native confirmation shows item
and folder counts. Check the current selection and job history again after
confirmation. Stop sharing, close request admission and drain native work.
Require exclusive maintenance access to app data. Original folders need no
access or write grant, even when offline.

Use the existing validated cache adapter for indexed entries. Replace
the selected SQLite database contents using the SQLite backup API and
the compiled empty schema, preserving the ID and OS activation binding.
Keep the catalog read-only until quit. Recheck the identity and contents
of private preferences and the app-local library pointer before removing
them. The library-side marker stays beside the empty catalog. Check the
WebView's local and session storage, request profile cleanup and quit.

## Consequences and evidence

The SQLite replacement is atomic. Preview removal, settings cleanup and
library detachment are separate operations. Failure after draining can
leave a partial reset and must report that possibility before shutdown.
A logical reset offers no secure erasure guarantee. OS credentials, backup
repositories, retained migration and recovery copies, unindexed files,
exports, photos and sidecars remain outside the reset.

Generated Windows tests exercise refusal, cancellation, reopening the
cleared catalog and preservation of neighboring files. See the
[implementation log](../IMPLEMENTATION_LOG.md) for remaining confirmation,
relaunch and packaged platform checks. No new filesystem IPC or original
mutation capability is granted.
