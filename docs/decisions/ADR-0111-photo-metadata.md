# 0111 — Catalog photo corrections

Accepted for the development build on 2026-12-28.

## Context

A scanner can encounter empty fields, unreadable fields and dates used only
for sorting. Filesystem timestamps, coordinates inferred from a place name
and suggested face names are insufficient evidence for metadata corrections.
Changing EXIF or sidecars would also affect the original and other tools.

## Decision

Schema 20 keeps the observed raw metadata, versioned per-photo corrections
and an append-only correction history. The current corrections match an
asset ID and file revision. Saving compares the source and correction
versions, the original tag list if changed and the chosen album version.
Validation and changes run on the catalog actor in one SQLite transaction.
A new file revision starts without inherited field overrides. On re-reading
the same revision, refresh the observed baseline and reapply current edits.

The effective capture time and camera use the existing indexed asset fields.
A local time supplied by the user has no inferred offset. The location view
combines observed indexed points with explicit coordinate pairs, using one
effective point per asset. Clearing a correction restores the baseline.
The issue view is shared by detail and query. Unknown or partial reads are
separate from missing scanned fields. Empty catalog tags are independently
observable. Unusable observed GPS and unparseable capture dates can be
flagged without declaring different creation and capture dates a conflict.

A single corrected photo can leave its current query. Reuse ordinary query
refresh and gallery positioning after a save. Show people as photo tags in
this editor. Face positions still require the explicit review in
[ADR 0109](ADR-0109-face-positions.md).

## Consequences and checks

No new filesystem capability, helper or network service is needed. Portable
catalogs include corrections and their history, which may contain location
and attribution data. XMP export retains its existing scope. History is
retained for evidence. The editor can clear field overrides and lets users
change tags or album membership again. It does not offer a history browser.

Older builds cannot open schema 20. The normal migration retains the old
catalog before upgrade. Generated Windows tests exercised migration,
rollback of a failed album edit, version conflicts, clearing overrides,
unchanged originals, issue filtering and navigation. See the
[implementation log](../IMPLEMENTATION_LOG.md) for the checks and remaining
platform gates.
