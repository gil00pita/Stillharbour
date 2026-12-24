# ADR 0103 — Video compatibility and the FFmpeg evaluation

2026-12-20. Accepted for mobile container discovery, playback diagnostics
and Windows fixture tests through the gallery cache and temporary playback
copies. Shipping FFmpeg and offering conversion to users remain proposed.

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
After playback failure it checks the current file again to distinguish a
missing or changed source from an available file the player could not decode.
The ISO reader records a recognized first enabled audio track in `video-v2`.
Existing `video-v1` metadata still permits original playback and refreshes
on a Windows rescan. The ordinary build rejects playback copy requests.

The [standalone tests](../../crates/core/tests/ffmpeg_probe.rs) exercise
HEVC MOV, H.264 and HEVC in MKV and VP8, VP9 and AV1 in WebM through two
fixture-only worker commands.
Both receive a read-only regular file as standard input. Rust meters seeks
and reads. The [C adapter](../../crates/core/native/ffmpeg_probe.c)
chooses a fixed demuxer from the input signature, refuses secondary opens, sets an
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

The same explicit filter path exercises MPEG transport and program streams,
ASF and FLV. Packetized headers may require a bounded parser pass (2 MiB,
one second of analysis, 64 probe packets). Metadata probing disables decoders.
Skip duration estimates from sparse MPEG timestamps. AVI and MOV tests cover
MPEG-4 Part 2 and ProRes. Only recognized audio and color labels go to Info.

The experiment renders 8-bit SDR at the five existing sizes with approximate
color. Tagged 10-bit BT.709 SDR uses BT.709 coefficients. The
[HDR adapter](../../crates/core/native/ffmpeg_hdr.c) takes limited-range
10-bit 4:2:0 BT.2020 non-constant luminance PQ and HLG to linear BT.709,
applies Hable tone mapping at a fixed 100 nit reference and 1,000 nit
nominal peak, then encodes sRGB. It scales before allocating float buffers.
Dynamic HDR and conflicting signals fail closed. Decoded frame tags may be
more complete than stream tags. The fixed test pixels check the chosen
conversion without establishing display calibration.

The fixture catalog uses `ffmpeg-video-fixture-v2` metadata. It cannot
authorize original playback. On Windows, the experimental build rechecks older
unknown MOV and MP4 observations on rescan. The ordinary build rechecks
experimental observations. The experimental cache uses its own processing
policy, can reuse previous ready previews and retries older failures.
The default desktop build does not load FFmpeg or read its preview policy.
The Windows tests cover jobs, cache reuse after reopening, replacement with
a different source revision, unchanged fixture bytes and H.264 playback
admission. The current experimental thumbnail policy is v7.
See the [fixture procedure](../DEVELOPMENT.md#ffmpeg-fixture-probe).

## Temporary MP4 experiment

Only after a failed original does the viewer request status. A separate
user action starts the [session job](../../crates/core/src/library/playback_copy.rs).
The production build cannot start it. The fixture build keeps one job
per library, runs the supervised worker on a read-only handle and stores
at most 16 MiB of MP4 bytes in memory. Accept at most 32 MiB of input and
120 seconds, 20,000 packets and a single video track with at most one audio
track. Transcoding further limits video to 2,073,600 pixels and 3,600
frames. The worker has a 12-second deadline and 512 MiB Windows memory
ceiling. Partial results are discarded. The session forgets the previous
copy on a new job or shutdown. No derived movie goes to disk.

The [adapter](../../crates/core/native/ffmpeg_playback.c) remuxes H.264 and
AAC independently, or converts eligible SDR pictures with OpenH264 and
selected mono or stereo sound tracks with the AAC encoder. Playback probing
can open AAC to inspect ADTS. It keeps display rotation and omits source
metadata dictionaries, attachments and chapters. Rust reopens the result
in memory, verifies the video sample and duration, and publishes the bytes
only on success. The distinct `compatibility-mp4-v1` route checks asset,
revision, policy and current original access on each seek. Activity reports
the current or latest result for this session. Canceling signals the
worker and prevents publication. Closing the viewer releases the media
element while preparation remains cancelable in Activity.

The [generated tests](../../crates/core/tests/ffmpeg_probe/playback.rs)
compare compressed audio and video packet hashes for a remux. They also
seek and decode frames from 19 MP4 results and recover a synthetic 440 Hz
tone from sound-bearing results. These checks cannot establish audible
output, long video behavior or general device compatibility.

## Windows 4K measurements

On 2026-12-20 the [benchmark](../DEVELOPMENT.md#ffmpeg-fixture-probe)
used a one-second, two-frame 3840 × 2160 HEVC test pattern on Windows
x64 with an NVIDIA GeForce RTX 3060 Ti. Each row includes process startup.
Times are medians of five launches. Memory is the largest sampled peak
working set. The worker read 303,726 bytes for each poster.

| Work                                  | Wall time | Process CPU time | Peak working set |
| ------------------------------------- | --------: | ---------------: | ---------------: |
| Debug worker, 256 px PNG              |   94.2 ms |          78.1 ms |         41.7 MiB |
| Debug worker, 2048 px PNG             |  474.1 ms |         468.8 ms |         50.6 MiB |
| SDK software decode and hash          |  219.5 ms |         218.8 ms |         69.5 MiB |
| SDK D3D11VA decode, download and hash |  537.2 ms |         531.2 ms |        145.9 MiB |

Both CLI paths decoded identical 8-bit 4:2:0 frame bytes with SHA-256
`6f7738f2ccf02b4d55d5e24b9de6ea846c2ec5b85d239cc36c152d064690ea1e`.
Retain software decoding for the short-lived worker. This result includes
GPU startup and download costs. It says little about longer clips or
steady-state playback. Other build checks ran on this development machine.
No battery was present. Neither power use nor packaged performance is qualified.

## Implementation plan and gates

1. **Discovery and metadata.** The mobile preset and generated matrix are implemented. Qualify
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
   Windows fixture checks cover cancellation, timeout, memory pressure,
   selected 10-bit color conversions and preview reuse. Check additional
   color spaces, real device layouts and retained previews on both targets.
   Bound any later search for a nonblack frame. Require
   packaged Windows and macOS evidence for each advertised combination.
3. **Playback.** Try the original first. Distinguish unavailable sources from
   unsupported codecs. Review the fixture approach and encoder licensing
   before any production offer. Verify seek, audible sound, cleanup and
   navigation in packaged builds on both platforms. Revisit storage limits
   before considering anything beyond the memory-only experiment.
4. **Performance and longer-tail formats.** The Windows comparison and
   generated container tests above cover this development machine.
   Repeat on battery-powered hardware with longer 4K clips on both targets
   and check device-generated color references. Continue qualifying
   discovery, metadata, thumbnails and playback independently.

No phase grants permission to rewrite an original, sidecar or saved filter.
