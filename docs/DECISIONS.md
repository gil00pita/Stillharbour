# Current implementation decisions

This page summarizes decisions reflected in the build. Detailed numbered ADRs
and their original alternatives/evidence are preserved in the
[architecture archive](changelog/2026-11-09/docs/decisions/README.md).
Historical status text is not a new validation result.

[ADR 0099](decisions/ADR-0099-video-posters.md) records how the worker
reads video metadata and prepares still frames for the gallery and viewer.
[ADR 0100](decisions/ADR-0100-video-playback.md) covers read-only video
playback and seeking in the large viewer.
[ADR 0103](decisions/ADR-0103-video-compatibility.md) records mobile video
discovery, the isolated FFmpeg evaluation and the remaining compatibility plan.
[ADR 0104](decisions/ADR-0104-people.md) covers temporary local face
grouping and confirmed photo name tags.
[ADR 0105](decisions/ADR-0105-mobile-backup.md) separates the shared desktop
workspace and test-only receipt experiment from proposed phone pairing.
[ADR 0106](decisions/ADR-0106-read-only-import.md) covers library protection,
manual import and the confirmed browser handoff.
[ADR 0107](decisions/ADR-0107-immich-server.md) sets the Immich server
target and limits the HTTPS experiment to generated data in test builds.
[ADR 0108](decisions/ADR-0108-library-home.md) records new local library
creation, the startup link and separation of catalog and photo folders.
[ADR 0109](decisions/ADR-0109-face-positions.md) links confirmed names to
revision-bound face positions in the local catalog.
[ADR 0113](decisions/ADR-0113-people-scan-cache.md) retains suggested groups
separately so only new or changed photos need detection.
[ADR 0110](decisions/ADR-0110-desktop-sharing.md) limits desktop-hosted galleries
to reviewed preview copies, session-only grants and an opt-in loopback service.
[ADR 0111](decisions/ADR-0111-guest-permissions.md) separates guest permissions
and incoming photos from catalog access and published previews.
[ADR 0114](decisions/ADR-0114-photo-metadata.md) stores photo corrections
alongside the People cache in schema 21. [ADR 0115](decisions/ADR-0115-app-data-reset.md)
covers the confirmed reset of the active catalog and settings.
[ADR 0116](decisions/ADR-0116-private-browser-login.md) adds a separate
password-protected browser view of cached library previews on loopback and,
when configured, through the HTTPS proxy at the saved hostname.

| Decision                        | Implementation                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Native desktop, modular backend | Tauri 2 shell; React/TypeScript renderer; Rust domain/adapters; local SQLite                                                          |
| Backend safety authority        | Typed IDs/data, root and revision checks, restricted capabilities; no arbitrary renderer shell/SQL/filesystem authority               |
| Read-only default originals     | Catalog annotations, bounded cache work and reviewed new exports; mutation and recovery execution gates stay closed                   |
| Photo rotation                  | [Versioned quarter turns](decisions/ADR-0101-catalog-rotation.md) in the catalog after EXIF orientation in both folder modes          |
| Viewer actions                  | [Checked previews](decisions/ADR-0102-viewer-actions.md) for local OCR and explicit system actions. Original files stay protected.    |
| Activity queue                  | [One execution slot](decisions/ADR-0112-activity-queue.md) for scans, previews and inspections with pause and priority controls       |
| Bounded resources               | Supervised media/helper processes, bounded queues/admission, virtualized feeds and versioned cache policy                             |
| Catalog organization            | Stable IDs, version checks, atomic album membership, retained tag history and consistent catalog outputs                              |
| Presentation                    | Shared Chakra v3 tokens and recipes, blue actions, tinted surfaces, no shadows, local Inter and next-themes system/manual appearance  |
| Map privacy                     | Bundled geometry/places by default; fixed NASA overview requests only after explicit Satellite selection                              |
| Structure review                | Whole-library bounded native previews and session presets; simulation is labelled and performs no filesystem operation                |
| Experimental separation         | Empty default Cargo features; copy/backup workflows and fixture instrumentation require nondefault builds                             |
| Evidence                        | Generated originals, native failure/recovery tests, exact artifact scope and current-head both-platform CI; no implied signed release |

See [Architecture](ARCHITECTURE.md), [Preservation](PRESERVATION_CONTRACT.md),
[Development](DEVELOPMENT.md) and [Release status](RELEASE_STATUS.md) for the active
contracts. Existing decisions retain their original numbers and must not be reused.
Record a material new architecture decision under [docs/decisions](decisions/README.md)
and update this summary only when its implementation is reflected in code.
