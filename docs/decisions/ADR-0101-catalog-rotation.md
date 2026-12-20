# 0101 — Catalog photo rotation

Accepted 2026-12-20 for the desktop viewer.

## Context

A viewer turn needs to survive navigation and restart. Session state loses
the choice, and writing EXIF or re-encoding a managed file requires original
mutation and recovery guarantees that the current build cannot provide.

## Decision

Schema 18 adds an append-only rotation history. The catalog actor checks the
asset ID, observed source revision and expected rotation version in one
transaction. Each turn records the next per-asset version, source revision,
available oriented dimensions, clockwise quarter turns, policy and timestamp.
Each version follows the previous version for that asset. A source mismatch
displays a warning and zero turns. A new user turn starts from that new basis.

Policy 1 rotates the decoded, EXIF-oriented image without changing its colour
processing. The renderer transforms the original or cached image at display
time. Cached pixels, source dimensions and exact duplicate evidence stay
unchanged. Page responses carry optional rotation data keyed by asset ID
alongside the existing packed rows. Portable catalog exports include history.
XMP exports do not write rotation.

Existing catalogs follow the retained pre-migration snapshot path. Older
builds reject schema 18. The separate restore validator still requires the
exact current schema. No helper, new permission or file writer is introduced.

## Verification and limits

Generated catalog tests cover reopen, stale saves, migration, source changes
and portable export. Viewer tests cover both directions, fit and zoom.
See the [implementation log](../IMPLEMENTATION_LOG.md) for results.
Writing managed files still requires reviewed plans, explicit approval,
exact-version recovery and the native failure and recovery gates in the
[preservation contract](../PRESERVATION_CONTRACT.md).
