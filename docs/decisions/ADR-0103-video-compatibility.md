# ADR 0103 — Video compatibility and the FFmpeg evaluation

2026-12-20. Accepted for mobile container discovery and Windows fixture
tests through the gallery cache. Shipping FFmpeg and creating playback
copies remain proposed.

## Why

The [video worker](ADR-0099-video-posters.md) can prepare a frame from
some H.264 tracks. The [viewer](ADR-0100-video-playback.md) relies on
the desktop media engine for both picture and sound. A file extension
cannot establish any of these capabilities. For example, a MOV clip can
contain H.264 or HEVC, and an AVI with a readable poster can fail to play.

Keep direct playback. Evaluate FFmpeg libraries behind the supervised worker
because its [custom I/O API](https://ffmpeg.org/doxygen/8.0/avio_8h.html)
can reuse the authorized handle and read budget. A general CLI taking paths
would introduce another file access boundary. An embedded player would also
require new rendering, input and accessibility integrations on both platforms.

## What runs today

New scans add M4V, 3GP and 3G2 through the existing ISO reader. Recognition
uses the movie brand. H.264 posters still require an independent sample.
Stored filters and existing motion companion classifications stay intact.
The viewer checks the current mobile container header before serving bytes.

The [standalone tests](../../crates/core/tests/ffmpeg_probe.rs) exercise
HEVC MOV, H.264 and HEVC in MKV and VP8, VP9 and AV1 in WebM through two
fixture-only worker commands.
Both receive a read-only regular file as standard input. Rust meters seeks
and reads. The [C adapter](../../crates/core/native/ffmpeg_probe.c)
chooses only the MOV or Matroska demuxer, refuses secondary opens, sets an
empty protocol allowlist and limits stream count. Metadata reads stream
headers without opening a decoder. Poster requests inspect at most 64 packets,
try the first video packet only if it is a keyframe, and return a framed PNG.
No file paths, raw tags or decoder logs go back to the caller.

The [Windows catalog test](../../crates/core/tests/ffmpeg_probe/catalog.rs)
uses the ordinary scanner and thumbnail queue with the experimental
`ffmpeg-probe` feature. When the ISO reader finds an unknown codec in MOV
or MP4, the file worker can identify HEVC using the same handle and read
budget. Both readers must agree on the track ID and dimensions. Posters
also require matching orientation, first sample position and byte count
inside the media payload. Exact quarter turns are applied once, even when
the decoder repeats the track's [display matrix](https://ffmpeg.org/doxygen/trunk/display_8h_source.html)
on the frame. Unsupported transforms and damaged frames leave metadata
available.

The MKV and WebM cases use an explicit scan filter. The
[header reader](../../crates/core/src/media/video/ffmpeg/ebml.rs) bounds
the EBML header to 64 KiB and requires one [DocType](https://www.rfc-editor.org/rfc/rfc8794.html#section-11.2.6)
of `matroska` or `webm`. It skips unrelated element values by length. The
shared Matroska demuxer admits VP8, VP9 and AV1 in the WebM path. A file
with a swapped suffix keeps its detected type. On rescan, the catalog
updates media eligibility even if the source revision is unchanged, keeping
the asset ID. The six default video extensions stay unchanged.

The experiment renders 8-bit 4:2:0 SDR at the five existing sizes with
approximate color. For 10-bit 4:2:0, the decoded frame must declare BT.709
transfer, primaries and matrix with no conflicting stream tags. The scaler
uses BT.709 coefficients for the 8-bit RGBA output. Check stream and frame
signals separately because a transfer tag can appear only on decoded
frames. PQ and HLG return a typed HDR preview error and retain metadata.

The fixture catalog uses `ffmpeg-hevc-fixture-v1` and `ffmpeg-ebml-fixture-v1`
metadata. Neither authorizes playback. On Windows, the experimental build rechecks older
unknown MOV and MP4 observations on rescan. The ordinary build rechecks
experimental observations. The experimental cache uses its own processing
policy, can reuse previous ready previews and retries older failures.
The default desktop build does not load FFmpeg or read its preview policy.
The Windows tests cover jobs, cache reuse after reopening, replacement with
a different source revision, unchanged fixture bytes and H.264 playback
admission. HDR rendering and audio decoding remain outside the experiment.
See the [fixture procedure](../DEVELOPMENT.md#ffmpeg-fixture-probe).

## Implementation plan and gates

1. **Discovery and metadata.** The mobile preset is implemented. Next qualify
   HEVC in MOV and MP4, then MKV and WebM with H.264, HEVC, VP9 and AV1.
   Identify exact containers, video and audio codecs, duration, rate, rotation,
   available dates and color tags. Keep unavailable fields unknown. Test
   mixed-case names, saved filters, malformed inputs, external references,
   misleading extensions, very large payloads and offline roots. Verify
   catalog reuse and version metadata before enabling another scan preset.
2. **Posters.** The Windows fixture tests reach the gallery cache for MOV,
   MP4, MKV and WebM.
   Before desktop integration, review a minimal pinned build for each target,
   disable network and unused protocols at build time, record source, flags,
   checksums and notices, and review licensing and security maintenance.
   Extend coverage to cancellation, timeout, memory exhaustion, additional
   10-bit color spaces, HDR tone mapping, retained older previews and
   device-generated layouts.
   Bound any later search for a nonblack frame. Require
   packaged Windows and macOS evidence for each advertised combination.
3. **Playback.** Try the original first. Distinguish unavailable sources from
   unsupported codecs. If approved, offer a local playback copy only when
   needed. Prefer remuxing compatible tracks. Otherwise evaluate H.264/AAC
   transcoding with reviewed encoders. Keep original bytes unchanged, use
   a bounded private cache keyed by source revision and policy, and expose
   preparation, cancellation and errors in Jobs. Verify seek, audible sound,
   disk limits, cleanup and navigation on both platforms.
4. **Performance and longer-tail formats.** Measure CPU, latency, peak memory
   and battery impact on generated 4K clips. Compare hardware decoding with
   a software fallback and verify color against reference images. Expand
   the fixture matrix to MTS/M2TS, MPEG, WMV, additional AVI codecs, ProRes,
   FLV and VOB according to library demand. Test discovery, metadata,
   thumbnails and playback independently.

No phase grants permission to rewrite an original, sidecar or saved filter.
