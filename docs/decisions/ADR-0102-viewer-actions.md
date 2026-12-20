# 0102 — Photo viewer actions

Accepted 2026-12-20 for the desktop viewer.

## Context

The two-bar viewer offers text recognition, printing, sharing, external
editing and system picture settings. Opening the source in an editor would
give that process write access outside the preservation workflow.

## Decision

The renderer requests a typed action with the asset ID, source revision,
cached edge and catalog rotation version. The
[native adapter](../../src-tauri/src/viewer_actions.rs) checks the current
record and reads the policy-keyed preview through the existing cache route.
It admits one operation at a time, bounds PNG decoding to a supported
256–2048 px tier and applies the catalog turn. This limits detail when the
available preview is smaller than the original.

- OCR uses Windows Media OCR or macOS Vision locally. The renderer receives
  at most 64 KiB of plain text and discards it when the selection changes.
- Print and Share receive a freshly encoded PNG on request. The browser
  prints the image alone or hands the file to an available system share sheet.
- External apps receive a randomly named PNG in application storage.
  The session holds at most 12 temporary files and releases them on normal
  teardown. A crash or an external process holding the file may leave a copy.
  Use Save As for edits. The renderer supplies no executable or path.
- Windows requests personalization through WinRT. macOS uses AppKit for
  the main screen and retains the selected background file in application
  storage. Lock screen changes are unavailable on macOS.
- The clipboard receives the displayed file name or path only after an
  explicit click. These strings never authorize filesystem operations.

The existing main-window request also supports entering and leaving full
screen. No new renderer filesystem or shell capability is granted. Delete
and source rewrites stay behind the [preservation contract](../PRESERVATION_CONTRACT.md).

## Verification and limits

See the [implementation log](../IMPLEMENTATION_LOG.md) for generated-fixture
checks. Native editing, printing, sharing and changing system pictures need
separate device checks. Availability depends on installed system features,
language support and device policy. Windows and macOS qualification remains open.
