# Release status

Stillharbour is in development. The default application enables browsing,
catalog organization, reviewed new metadata exports and read-only analysis.
It does not enable original-file mutation or production backup/recovery execution.

The [Activity queue](decisions/ADR-0112-activity-queue.md) coordinates file
scans, preview generation, People and library inspections in the open catalog.
Queued tasks support priority changes and pause. Queue order is session-only.

Utilities lists Backup (including Restore), Folder Sync and Devices separately. The [mobile receipt
and Immich HTTPS experiments](MOBILE_BACKUP_PLAN.md) run only in Rust tests.
First run saves a layout, an optional address and opt-in tasks for Activity.
Only the read-only People and duplicate scans can start automatically.
Backup and mobile sync entries are setup reminders. Settings offers a
confirmed browser handoff and DNS check. The desktop build has no phone
pairing, network receiver, DNS updater or background upload.

[Desktop sharing](decisions/ADR-0110-desktop-sharing.md) can serve reviewed previews and receive optional
private photo contributions through a separately configured HTTPS proxy on
this computer. Received JPEG copies are temporary.
[Browser login](decisions/ADR-0116-private-browser-login.md) supports
direct sign-in on this computer or a private HTTPS proxy using the saved
hostname. Both services start off and listen on IPv4 loopback only. External access, public internet hosting and packaged
operation remain unqualified.

[Photos import](IMPORT_SOURCES.md) indexes a reviewed folder in place. The
other source choices guide local selection or browser download. Direct
server, phone and provider transfers remain unavailable. Network roots and
non-NTFS Windows media have no new support claim.

The [video compatibility experiment](decisions/ADR-0103-video-compatibility.md)
is limited to generated Windows fixtures. The ordinary viewer checks source
availability on playback failure. FFmpeg and temporary MP4 preparation
remain excluded from shipping builds. The separate [Windows poster
worker](decisions/ADR-0099-video-posters.md) can tone-map selected 10-bit
HEVC PQ and HLG frames to sRGB through an installed LibVLC 3 runtime.
HDR playback output and packaged qualification remain open.

[Saved face matches](decisions/ADR-0113-people-scan-cache.md),
[confirmed positions](decisions/ADR-0109-face-positions.md) and
[photo corrections](decisions/ADR-0114-photo-metadata.md) use catalog
schema 21. Opening a supported older catalog retains a pre-migration copy.
Older builds cannot open the upgraded catalog. The separate restore validator
requires the current schema. No original metadata writes are enabled.

Windows CR2 compatibility is limited to [bounded embedded previews](FORMAT_SUPPORT.md)
and supported metadata. Packaged RAW support and full sensor decoding remain
outside this evidence.

[App reset](decisions/ADR-0115-app-data-reset.md) is a logical reset of
the active catalog and settings. It retains recovery copies, OS credentials
and backup repositories. Generated Windows catalog tests and a WebView
cancellation check cover separate parts of the workflow. Packaged
confirmation, privacy cleanup and relaunch still need both native gates.

## Product boundaries

| Area                                             | Status                                                                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Default native app                               | Implemented; see [build capabilities](CODEX_SPEC.md)                                                              |
| Experimental copy and backup workflows           | Implemented behind nondefault features and tested with disposable fixtures; not accepted production capabilities  |
| Original rename/move, duplicate quarantine/purge | Disabled                                                                                                          |
| Production snapshots, restore and schedules      | Disabled pending preservation/recovery qualification                                                              |
| Signed distribution                              | Developer ID/notarization, Windows signing and trusted distribution acceptance remain open                        |
| Clean-machine installation and upgrades          | Acceptance remains open; development hosts and disposable CI runners are not substitutes                          |
| Formats and operating systems                    | Bounded evidence only; see [format support](FORMAT_SUPPORT.md)                                                    |
| Accessibility and performance                    | Bounded tests exist; whole-application and declared reference-hardware acceptance remain open                     |
| Editing, provider imports and mobile             | Catalog rotation and external preview copies only. Original edits, provider imports and mobile remain unavailable |

## Gates that remain binding

Before enabling an original-file operation, require immutable reviewed scope,
fresh identities and revisions, companion coverage, durable journaling and
verified exact-version recovery in an appropriate independent failure domain.
Keep source/destination-only files and retained versions. Do not enable execution
to bypass an unavailable recovery provider or an unrun native check.

Release qualification also requires exact artifact/resource provenance, signatures,
notarization where applicable, helper/codec behavior on clean target machines,
current dependency/license review, installed-package instrumentation exclusions,
recovery and upgrade tests, and the applicable native failure/concurrency matrix.
Minimum OS values in configuration do not establish minimum-OS support.

Full-app keyboard, VoiceOver/NVDA, high-DPI and reduced-motion acceptance is not
established by an isolated component or bounded manual review. Performance claims
need the declared workload, hardware, complete process attribution and exact
build inputs; historical benchmark reports retain their original limits.

The complete earlier [acceptance backlog](changelog/2026-11-09/docs/ACCEPTANCE_TESTS.md),
[preservation tests](changelog/2026-11-09/docs/PRESERVATION_TESTS.md) and
[release evidence matrix](changelog/2026-11-09/docs/M6_EVIDENCE_MATRIX.md) remain
preserved obligations, not newly passing results or waived requirements.

## CI and evidence

[Tagged test installers](DEVELOPMENT.md#tagged-test-installers) are development
artifacts for Windows x64 and Apple Silicon. Windows signing, Developer ID,
notarization and clean-machine installation remain unverified. The worker
smoke test runs before upload and does not install the package.

Before merging, require current-head passes for native macOS, native Windows and
both transport jobs. See [Development](DEVELOPMENT.md#validation-and-ci) for the
exact checks. A documentation cleanup is not release certification.

Read dated outcomes in the [implementation log](IMPLEMENTATION_LOG.md) and
[archived reports](changelog/README.md). Ignored `.context` artifacts can be local
or unavailable in another checkout. Do not infer a test pass from a filename,
old CI run or historical status paragraph.
