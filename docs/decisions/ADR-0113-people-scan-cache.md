# ADR 0113 — Reuse per-photo face detections

Accepted for development on 2026-12-28 at the owner's request. Extends
[People](ADR-0104-people.md) and [confirmed positions](ADR-0109-face-positions.md).
The retention decision below replaces their session-only rule for unconfirmed
face positions and group membership.

## Decision

Use a derived table in catalog schema 21. A successful photo scan saves
normalized rectangles and random group IDs, or an empty list for a photo with
no detected faces. It records the asset ID, file revision, rotation version
and processing policy. Query matching current records only. Omit missing,
excluded and replaced versions. Keep skipped or failed new versions eligible
for retry. A policy change requires a new scan.

Opening People restores groups from bounded pages of the current catalog.
Render visible portraits from ordinary previews. No detection runs on open.
An explicit **Scan changes** checks catalog IDs in batches and sends only
uncached eligible photos to the detector. When new photos need comparison,
the matcher reconstructs references from up to three saved photos per group.
Read each selected photo once, combining its saved boxes and skipping crop
encoding. Discard recognition vectors with the worker. **Rescan all** bypasses
the lookup for the selected scope. Each successful result replaces the prior
entry for that photo. Scan completion, cancellation and process exit leave
completed photo records intact. An interrupted scan keeps its precise cursor
only in the existing process-local recovery point.

### Grouping policy update (2026-12-29)

The [multi-example matcher](ADR-0104-people.md) uses
`tiny416-055-recognition-v2`. Ignore v1 results, including no-face entries,
until a user requests a scan to replace them. This requires no schema change.
Reviewed names and positions are independent of this policy. Use the same
policy for WebGL and CPU because both run the same models and grouping rules.

## Privacy and recovery

Treat suggested groups as sensitive catalog data. The table holds no names,
portrait images or recognition vectors. Confirmed names still require explicit
review and an unambiguous position on the same photo revision. Group membership
never authorizes tagging. Clearing results removes derived records in scope.
It leaves originals, confirmed names, tags, and previous catalog copies intact.
Full catalog copies include the new table. It is excluded from photo metadata
exports and guest galleries.

Use the existing verified snapshot and schema migration path. Old builds
cannot open an upgraded catalog. The separate restore validator still requires
the current schema. A cache in another database would need its own catalog
binding, lifecycle, access control and recovery checks.

## Verification

Run the [catalog and People checks](../DEVELOPMENT.md) with disposable
catalogs. Cover schema 19 upgrade and rejection of unexpected objects,
process exit at each migration stage, cache reopening, unchanged photos,
empty detections, changed revisions, stale policies and explicit full rescan.
See the [implementation log](../IMPLEMENTATION_LOG.md) for executed checks.
The packaging and original-file mutation gates are unchanged.
