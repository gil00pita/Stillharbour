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

## Windows MP4 thumbnails, 2026-12-29

A movie can start between keyframes. Locate the first listed sync sample
through its sample-to-chunk runs, sizes and offsets. Require a known
description and containment in one media payload. Read only that sample.
When the sync table is absent, continue to try sample one.

Keep the built-in H.264 decoder first. The Windows desktop can also use
the existing LibVLC 3 installation for compatible AVC, 8-bit HEVC and
MPEG-4 Part 2 frames. Only the supervised file worker supplies this
decoder. The [sample adapter](../../crates/core/src/media/video/sample.rs)
checks the selected track ID, local data reference, sample description
and dimensions. It builds a small in-memory movie containing one sample
and its decoder configuration. Two timestamps reference the same bytes
so a decoder waiting for a subsequent picture can display the first one.
The input omits audio, original references, metadata tracks and edits.
Apply the original rotation once when rendering the PNG.

The [Windows worker](../../src-tauri/src/avi_worker.rs) uses memory callbacks,
a fixed MP4 demuxer and no audio. It stops waiting after six seconds.
The parent deadline, inherited handle and memory limits still apply.
This creates no playback file or external player. It does not enable
the experimental FFmpeg build. The ordinary v10 thumbnail policy retries
older failures on demand and keeps successful v8 previews readable.

## Windows HDR posters, 2026-12-29

For HEVC Main 10, [inspect the colour signals](../../crates/core/src/media/video/hdr.rs)
in the container and sequence parameter set. Unspecified values may be
resolved by explicit stream values. Require a consistent limited-range
BT.2020 non-constant luminance PQ or HLG signal and progressive 4:2:0
with left or top-left chroma. Reject changes of sequence parameters,
dynamic metadata, extra layers and unverified colour before decoding.

Request I0AL planes from LibVLC 3. Accept only that 10-bit format, with
aligned, padded plane storage sized to the requested tier. The [Windows
renderer](../../src-tauri/src/avi_worker/hdr.rs) interpolates chroma,
linearizes PQ or HLG, converts primaries and applies a shared Hable gain
before encoding opaque sRGB. Use the 100 nit reference and 1,000 nit
nominal peak from the generated colour checks. These previews are
approximate. They never change playback, sidecars or source pixels.

The v11 policy retries earlier failures on demand and accepts successful
v10 previews. The separate FFmpeg experiment remains fixture-only.
