# ADR 0099 — Read video headers and a single frame in the media worker

Accepted for implementation on 2026-12-20. Platform qualification remains open.

## Context

Photo libraries also contain large video files. Reading them into the 32 MiB
still-image buffer excludes many ordinary clips. The renderer needs an image
for browsing and metadata for the inspector. It has no general filesystem
authority.

## Decision

Use the existing supervised child and cache. For video, pass a read-only
handle from the authorized library directory as standard input. The child
bounds seeks and reads, parses track metadata independently and, on preview
requests, decodes a single sample into the existing PNG rendition format.
The worker can seek past a video payload to read a movie header at the end.
The catalog records no full-file digest from partial reads. Existing source
revision checks, worker deadlines, output limits and cancellation still apply.

Use mp4parse for a bounded movie box and rust_h264 for an independent H.264
frame. Validate coded geometry before decoding. Inspect AVI chunks and decode
Motion JPEG with the existing JPEG pipeline. Keep preview and index failures
separate. Advance the thumbnail policy to invalidate earlier failure records
while retaining usable older cached images.

Passing media paths or URLs to the renderer would bypass native access checks.
Bundling a general-purpose transcoder would require additional reviewed native
packages and protocols. These approaches were unnecessary for still frames.
No playback or media editing permission was added.

## Consequences and evidence

[Format limits](../FORMAT_SUPPORT.md) describe supported inputs and assumptions.
The [worker tests](../../crates/core/src/media/video.rs) exercise frame output,
bad offsets and truncation. The [Windows library test](../../crates/core/tests/windows_library.rs)
verified scan results, generated thumbnails and unchanged fixture files.
See the [implementation log](../IMPLEMENTATION_LOG.md) for local checks.
Native macOS and packaged acceptance remain open.
