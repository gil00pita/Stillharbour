# 0109 — Confirmed face positions

Accepted for the development build on 2026-12-28. This updates the
tag-only persistence decision in [ADR 0104](ADR-0104-people.md).

## Context

A photo tagged Alex and Sam needs a way to show who is where. Tag order,
detection order and similarity across photos do not establish that link.
Keeping a recognition index would retain sensitive data beyond this need.

## Decision

Schema 19 adds `photo_face_names` keyed by photo ID and exact tag. Store the
source revision and rectangle in millionths of the centred square around
the EXIF-oriented preview. Undo catalog quarter turns when saving and
reapply them when reading. This gives exact rotation without retaining
pixels or facial descriptors. Photo details can display the saved boxes
independently of a scan.

The catalog actor checks photo IDs, media types, source revisions, rotation
versions and bounded positions. The tag and link commit together after
confirmation. One label can mark one face per photo. Reject a second label
on a substantially overlapping box or moving a label to another box.
People corrections must reference the exact reviewed box. A trigger clears
links on source revision change or when an ordinary tag edit drops the label.
Restoring a tag alone cannot restore a deleted link.

On rescan, use a saved rectangle only when the intersection over union is
at least 70% with no competing detection or saved rectangle at or above
50%. Use the original saved box for edits. Uncertain matches stay unnamed.
No other photo inherits the name. Detection groups, crops, unconfirmed
boxes and recovery state remain temporary.

## Migration, privacy and checks

Retain the normal pre-migration snapshot. Schema 18 tags have no positions
and migration leaves them that way. Older builds reject schema 19. Full
catalog snapshots contain this private information. The portable metadata
export allowlist excludes the position table. Tags can still carry names.
No source or sidecar writes, new runtime, network access or release gate
changes are involved.

See [acceptance checks](../ACCEPTANCE_TESTS.md#people) and the
[implementation log](../IMPLEMENTATION_LOG.md) for platform evidence.
