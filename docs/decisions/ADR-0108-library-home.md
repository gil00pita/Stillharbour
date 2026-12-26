# ADR 0108 — Local library home

Accepted 2026-12-26 for new desktop libraries.

## Context

Starting with existing photos made library creation indistinguishable from
registering a source. The scanner and the catalog activation service require
separate roots. Putting SQLite inside a scanned tree would expose the live
catalog and cache to scans and utility operations.

## Decision

Use one empty local folder as a container. Create a visible `Photos` root and
a hidden `.stillharbour` data directory. The latter holds the active SQLite
catalog, native activation records, workers and caches. Preserve the original
application data location as the startup anchor. An unmodified bootstrap
catalog with no roots can create a new library. Existing populated catalogs
continue opening in place. There is no migration or general catalog picker.

The creation picker has its own native selection ID. Check all entries,
identity, local volume and overlap when selecting and again after native
confirmation. Never adopt an existing directory or clean up a partial
destination automatically. Register only the newly created empty Photos
folder as Managed, without scanning external data. Use the existing schema and activation
mechanism. Publish the app-data link last, using exclusive creation. Reopen
the app to acquire the normal lifetime lock and start workers. Match the
bounded link against the native folder identity, volume and library record.
A linked library requires an existing OS activation record. Missing or
mismatched linked storage stops startup.

The layout must be selected before creation. Keep the initial choice in the
library record. Settings stores the validated formatter rules by catalog ID
in local WebView storage. Clearing that storage restores the initial choice.
Import registers reviewed read-only sources in place. A new-folder mode
default would have no effect, so the UI no longer offers it. Retain the
stored preferences schema and existing per-folder protections. Neither changing the
preference nor simulating a preview grants permission to reorganize originals.

Existing library import is a separate entry point on first run and in
Settings. Register the sibling Photos folder under its saved display label
using the normal location and overlap checks. Use current native identities,
including when transferred to a different device. Never follow the marker's
stored directory during import. The marker and SQLite header identify the
format only. No imported SQL runs. The selected library stays untouched
and the current catalog retains its previous roots. If this is the first
library, use the device's local bootstrap catalog for the new index.
No other roots, catalog annotations or activation rights are transferred.

## Limits and checks

Use only unsynced local storage. Known cloud locations and unsupported
volumes are refused, but arbitrary sync clients cannot be detected reliably.
The library depends on its original local path, application data and OS
credentials. A hidden directory provides no encryption or independent backup.
Directory checks cannot exclude every concurrent external writer. An
interruption can leave retained partial output requiring review.

Generated Windows tests cover nonempty destinations, selection changes,
creation, the hidden attribute, catalog reopen and missing or replaced storage.
See the [implementation log](../IMPLEMENTATION_LOG.md) for the scope of
validation. Packaged and cross-platform gates remain open.
