# 0104 — People and reviewed name tags

Accepted for the development build on 2026-12-23.

## Context

People should help a user tag the same person across photos. Faces can be
missed, two people can look similar and a single photo can contain multiple
people. Derived face data and saved names are sensitive.

## Decision

Start analysis only from **People**. Use the existing library cursor, still
format allowlist generated from the native discovery preset, thumbnail queue
and checked, rotation-aware 512-pixel preview action. Each request references
catalog IDs and revisions. The renderer receives no new path authority.

The original CPU and single-reference decisions below are superseded by
the 2026-12-29 update.

Run the [bundled models](../DEPENDENCIES.md#people-worker) on the CPU in a
dedicated Web Worker. This keeps inference off the UI thread without a
cloud service, new native runtime or broader network policy. The trade-off is
a larger worker and potentially long scans. The worker sees preview pixels
and returns face crops and group numbers. It receives no names or paths.
No face descriptor crosses the worker boundary or enters the catalog.

Compare each descriptor against the first face in each group using Euclidean
distance below 0.5. Prefer the nearest eligible group. Exclude groups already
matched in the same photo. This avoids linking people through long chains of
weak matches. The choice favours more reviewable groups and can split one
person across groups. The threshold is a heuristic, not a confidence score.
Process one preview at a time and at most 16 detections per photo. Stop at
a page boundary before another 32 photos could exceed 5,000 faces. Continuing
creates fresh groups. The worker terminates on completion, cancellation or
failure. The review keeps only temporary crops and photo references.

A name is an ordinary exact catalog tag. An independent person table would
require reconciling tag edits, deletions and migrations. Existing filters
and tag albums already provide the desired grouping. Reviewers can deselect
wrong matches and use the same name across groups. The Rust catalog actor
validates distinct present photo IDs, media formats and source revisions in
the same transaction as the additive tag merge and 64-tag check. Existing
source observations, originals and sidecars remain unchanged. This operation
does not infer identity from existing tags or edit them automatically.

### Live review and corrections (2026-12-26)

Publish each photo's matches once. Keep worker group numbers separate from
confirmed name labels. A save moves only the reviewed faces into the named
group, even if more results arrived while the write was pending. New matches
remain available for explicit review. Cancelling preserves partial results.

For corrections, validate the same photo references and require the exact old
label on every selected photo. Replace or remove that label in one transaction
using the existing tag history and override triggers. No global rename occurs.
The user can explicitly identify a prior tag on a single photo after a rescan.

### Navigation during a scan (2026-12-27)

Keep the scan owner mounted within the open catalog. Hide the People view
on navigation while retaining its review draft and selection. The worker
continues until completion, cancellation, failure or catalog teardown.
Keep the bounded batch in memory until cleared, replaced or closed.
Confirmed tags persist across sessions. See [ADR 0109](ADR-0109-face-positions.md)
for the subsequent addition of confirmed face positions.

Request each preview against the current gallery generation. If a new
viewport supersedes an in-flight request, retry that photo within the
existing attempt limit. Background matching never advances the generation
or cancels the visible gallery's pending previews.

### Interrupted scans and confirmation (2026-12-28)

The native shell keeps one volatile recovery point per open catalog. Each
checked item advances the page cursor or checked prefix and appends at most
16 detections. Retain up to 5,000 detections with asset IDs, revisions,
rotation versions, group numbers and normalized rectangles. Never persist
these records to disk or include pixels, recognition vectors, entered names
or approvals. Discard them on completion, cancellation, clearing or exit.

After a WebView reload the user can resume. Recheck asset and rotation
versions, rebuild crops from local previews, and reconstruct group anchors
inside the new worker. Preserve missing group numbers and reject a changed
page prefix. Rebuilding costs more than saving biometric vectors but keeps
those vectors inside the worker. Confirmation remains separate from recovery.
Photo tags alone hold no face positions. Confirming a name, correction or removal
writes only the reviewed selection. Cancel returns to editing.

### File scan coordination (2026-12-28)

Use the library's single native scan permit for the lifetime of a People
worker. The open People view owns one cancellable request and retries
admission once a second while the permit is busy. Waiting consumes no
worker thread and leaves the prior batch or recovery point intact. The
shell releases the permit when its owner finishes or the WebView reloads.
A late completion from a former owner cannot release a newer worker.
The separate preview queue remains available to the gallery and matcher.

## Evidence and limits

See the [People checks](../ACCEPTANCE_TESTS.md#people) and dated
[implementation log](../IMPLEMENTATION_LOG.md). The two test-only drawings
use canvas ellipses and radial gradients. The second changes the scale and
angle of the first face and adds another person.
Recognition quality, large-library throughput, platform compatibility and
model distribution review remain release considerations.

## Reviewed visibility and multi-person merges, 2026-12-28

The user can explicitly hide the currently reviewed positions from People.
On this device, a per-catalog preference stores the asset ID, source and
rotation revisions and exact rounded rectangle for each chosen position.
New or changed matches stay reviewable. Never use a transient group number
or a saved biometric descriptor as a persistent identity. Showing hidden
matches again removes the preference for those positions. No tag or album
changes follow from hiding.

The multi-group review collects each selected face and any previous
confirmed label. The native catalog transaction checks source identity,
rotation, position and existing links before replacing labels. One failure
rolls back the whole merge. Do not infer approval for new arrivals.

### WebGL fallback and multiple examples (2026-12-29)

Prefer the existing TensorFlow.js WebGL backend in the same dedicated worker.
Use CPU if selection fails or the context is unavailable. Verify the context
before and after inference. Race the inference against a context loss event
so a pending graphics read cannot strand the photo. On failure, discard
staged descriptors, reload bundled weights on CPU and retry the same pixels
once. Keep CPU active
for the worker lifetime. Decode previews, encode review crops and publish
results outside the retry. CPU errors still fail the scan. The reported
backend identifies the execution path, since software WebGL is possible.

For each suggested group, retain the first descriptor and up to two further
direct matches in worker memory. Require Euclidean distance below 0.5 to
that first example to learn a pose, and at least 0.1 between examples.
Prefer a larger minimum pairwise distance when replacing secondary examples.
Keep direct matches eligible. When another example is closer than 0.4,
also consider the mean squared distance to it and the first example.
Use the lower score. A match outside the direct limit requires distance
below 0.58 to the first, score below 0.25 and a gap of at least 0.025 to
the next candidate. A group is still eligible only once per photo. These
are conservative heuristics for suggestions and need accuracy evaluation
across poses, lighting and similar-looking people before release.

The [cache policy](ADR-0113-people-scan-cache.md) changes to v2. No vectors
are stored. Rebuilding examples from available boxes can differ from an
uninterrupted scan, especially after a source becomes unavailable.
