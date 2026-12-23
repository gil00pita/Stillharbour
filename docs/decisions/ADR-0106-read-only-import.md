# ADR 0106 — Read-only libraries and manual import

Accepted for the desktop implementation on 2026-12-23.

## Context

Users need a quick way to add photos without allowing utilities to change a
library. A previously reviewed external destination can later become a library.
A button state or a saved folder preference cannot establish write authority.

## Decision

Use the existing native folder selection and scan pipeline for
[manual import](../IMPORT_SOURCES.md). Keep the new root referenced even when
the user's normal default is Managed. The existing Add folder flow still
supports explicit management. A catalog edit can change an annotation without
modifying the media, its sidecars or any directory in the library.

Use native directory identities and held ancestor chains in Rust. Serialize
registration, relink and actual permission changes with destination reviews
and exports. Acquire a shared read lease for the location during each change.
Recheck local write destinations against current referenced roots under the
writer's lease, including previously external destinations and snapshot
repositories. Reject unprovable same-volume separation. A mode change compares
the stored grant and identity in the catalog transaction and removes a
downgraded preferred destination. Keep application data separate from roots.

An approved restore can recover from a missing original on the same volume.
Match the snapshot's root ID, native path, object identity and volume to the
catalog. Open the original's parent and confirm that the entry is absent.
Reject inaccessible parents, occupants at the old path and writes at or
below the retained original identity, including a moved folder. Reject
outputs above the recorded location too. Normal writes keep the stricter
requirement to reconnect an unavailable root on the output volume.

Treat local repository inspection as a write because even
[restic's configuration read](https://github.com/restic/restic/blob/v0.19.1/cmd/restic/cmd_cat.go#L71)
can create a lock. Recheck the catalog under the lease before reconciliation,
retained-file verification and catalog recovery. Standalone repository
identity checks take their own lease, including when reauthorizing a saved
profile for a missing original. This requires the same native separation
checks and a matching source in the profile. A new grant cannot reactivate
an import preference hidden by an older catalog.

The renderer can submit a user-entered HTTPS URL through a typed command.
Rust rejects ambiguous targets and embedded credentials, displays the
canonical URL for native confirmation and sends it to the platform browser.
No shell command, generic opener capability, network client, stored URL,
archive extraction or provider credential is needed. Browser history, network
traffic and downloads are controlled by the external browser. This avoids
introducing a downloader and parser into the desktop application.

## Consequences

Manual import leaves originals where the user chose them. An offline drive
can leave the catalog without an available original. Direct transfers,
phone pairing and managed destination copies require separate qualification.
A busy writer prevents a permission change until it ends. A legacy library
containing the app data directory prevents library service startup. Do not
attempt automatic relocation or deletion. See [acceptance checks](../ACCEPTANCE_TESTS.md)
and the [implementation log](../IMPLEMENTATION_LOG.md) for actual coverage.
