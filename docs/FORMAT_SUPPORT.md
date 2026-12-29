# Format and platform support

Discovery, preview decoding, original viewing, metadata extraction and integrity
validation are separate capabilities. A recognized extension or cached thumbnail
does not establish full-media validity, original accessibility or universal
camera support. This page summarizes the implemented adapters and bounded evidence;
it does not certify a released package.

## Platform boundaries

| Platform                                                     | Implemented scope and limits                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Apple Silicon macOS                                          | Native folder identity and scanning, metadata helpers, guarded originals, ImageIO/ColorSync previews and bounded video adapters |
| Windows local NTFS                                           | Native folder identity and scanning, JPEG/PNG/WebP previews, EXIF/GPS and ICC processing, and bounded video adapters            |
| Intel macOS, network roots, other Windows filesystems, Linux | Not established supported product targets by existing evidence                                                                  |

Configured minimum macOS 13 does not prove acceptance on that OS. Development/CI
hosts do not establish clean-machine install, helper availability, signing,
notarization or every codec combination. See [release status](RELEASE_STATUS.md).

## Media paths

| Media                                        | Capability boundary                                                                                                                          |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| JPEG, PNG, WebP                              | Rust baseline decoder and bounded previews; admitted originals can be served through the guarded original protocol                           |
| HEIC/HEIF                                    | macOS native previews; detected still-image originals on compatible macOS WebKit within the original-route limits                            |
| TIFF, GIF, BMP                               | Bounded macOS native preview evidence; no every-frame or multipage validation claim                                                          |
| Canon CR2 on Windows                         | Reads EXIF and a single embedded JPEG strip in IFD0 of compatible little-endian CR2 v2 files under the worker limits. No sensor development. |
| Selected RAW files                           | macOS preview evidence for pinned CR2, CR3, NEF, ARW, DNG and RAF samples; no full-resolution RAW developer or all-camera claim              |
| MP4, MOV, M4V, 3GP, 3G2                      | Track metadata and a still from the first indexed H.264 keyframe. Additional Windows previews depend on installed LibVLC 3.                  |
| AVI                                          | Track metadata and a still from a compatible Motion JPEG stream                                                                              |
| Other video codecs                           | Track details can remain available when the desktop media engine cannot play a codec                                                         |
| Unrecognized, malformed or unsupported media | Originals remain retained; explicit metadata/preview failure states replace invented success                                                 |

The Windows CR2 worker uses the embedded JPEG dimensions and IFD0 orientation.
The 32 MiB input budget applies to the entire file. Missing, malformed or
unsupported previews can leave a catalog entry without an image. A readable
preview says nothing about the integrity of the RAW sensor data. macOS keeps
its existing ImageIO path. Packaged camera coverage remains a separate gate.

The direct-original route admits supported static media only within 32 MiB and
32 million pixels, with native root/identity/revision checks and explicit fallback.
Derived renditions are bounded and do not rewrite source bytes. Larger-image
JPEG/PNG/TIFF adapters and the tall-JPEG path have their own policy-specific
read/dimension/time/memory limits; do not substitute an older generic limit for
the running adapter's policy.

Deep integrity decoding is bounded to supported static PNG/JPEG/WebP. It does not
validate complete RAW payloads, every animation frame, all pages, HDR behavior or
every embedded metadata ecosystem. Normalized-pixel duplicate matching has its
declared static PNG8 policy and requires manual review.

## Video and camera details

The large viewer uses the desktop webview's local video and audio decoders.
Playback depends on the container, codec and operating system. Gallery
posters use a separate decoder, so a visible poster does not guarantee that
the movie will play. An unsupported clip keeps its available still and Info.
When playback fails, the viewer checks whether the original is still
reachable. Info shows recognized AAC, MP3, FLAC and Opus sample descriptions
in ISO movies. There is no automatic conversion or external player launch.
Click the picture in the viewer to pause or resume playback. You can also
use the player controls to pause, seek or change the volume where available.

When the gallery includes an available video, Stillharbour checks for VLC
and asks its built-in player about H.264, AAC, HEVC and 10-bit HEVC. A
notification explains any limits. **Get VLC** opens VideoLAN’s website
after confirmation. **Check again** repeats the local checks. After installing
the Windows decoder, use **Settings → Preview cache** to generate previously
failed thumbnails. Dismissal lasts until the app closes. Reported playback
capabilities cannot guarantee that an individual file will play.

For compatible single-RIFF Motion JPEG AVI files the viewer can fall back
to video-only playback of individual JPEG frames. The bounded frame index
can reject long or interleaved clips. The Windows viewer can use the
installed LibVLC 3 runtime for other compatible AVIs, including the generated
MPEG-4 Part 2 sample. **Open with → VLC** separately hands an authorized
AVI or supported ISO movie to the installed player on request. See the
[playback decision](decisions/ADR-0100-video-playback.md).

The Windows desktop can use the 64-bit LibVLC 3 runtime installed in
Program Files for additional video posters. The supervised worker gives
it a single local keyframe in memory, with sound disabled. Generated
samples cover MPEG-4 Part 2 MP4 and 8-bit HEVC MP4 and MOV. This also
provides a fallback for compatible H.264 samples the built-in decoder
cannot decode. The app keeps working without VLC. When a poster is
unavailable, open the item to try direct playback. See the
[poster decision](decisions/ADR-0099-video-posters.md).

For 10-bit HDR video, the Windows worker can create an sRGB thumbnail
from an HEVC keyframe in MP4 or MOV. It requires limited-range 4:2:0,
BT.2020 non-constant luminance, PQ or HLG, and consistent colour tags.
The worker reads the stream and container tags before choosing a transfer
function. Dynamic HDR such as Dolby Vision or HDR10+, full-range video,
10-bit SDR and ambiguous tags are outside this preview path. Tone mapping
approximates the colours for browsing. The original and playback are unchanged.

The [FFmpeg evaluation](decisions/ADR-0103-video-compatibility.md) runs
only in a separate Windows fixture build. The gallery tests include HEVC MOV
and MP4, H.264 and HEVC in MKV, and VP8, VP9 and AV1 in WebM. The MKV and WebM
tests use an explicit filter. Other generated samples cover MTS/M2TS, MPG,
VOB, WMV, FLV, MPEG-4 Part 2 AVI and ProRes MOV. The worker converts tagged
10-bit BT.709 SDR and tone-maps selected 10-bit BT.2020 PQ and HLG frames
for 8-bit display. An independent test makes short in-memory MP4 copies
from compatible SDR samples. HDR playback copies remain unavailable.
This experimental decoder has no shipping support claim.

The [video worker](../crates/core/src/media/video.rs) reads at most 32 MiB
in 4,096 bounded requests, with at most 16 MiB per read. Container size
can exceed that budget. Library workers have a 12-second deadline. Windows
limits video worker process memory to 512 MiB. macOS samples resident memory
against a 512 MiB threshold. Poster limits are 8,192 per side and 16,777,216
pixels. H.264 posters use 8-bit SDR with a limited-range BT.709 HD or
BT.601 SD approximation. Rotated track matrices are handled for quarter
turns. Fragmented or protected movies, external tracks, HDR output, complex
edit lists and exact color reproduction are outside this scope. Metadata
includes coded dimensions, available duration, average frame rate, codec
and available movie creation time. A container timestamp may reflect an export.

On Windows the JPEG, PNG, WebP and compatible CR2 worker collects available
EXIF camera and lens fields, ISO, aperture, focal length, exposure, capture
time, Artist and Copyright. Other metadata namespaces or separate sidecars
may still contain additional attribution. The macOS reader also requests
Creator and Rights from ExifTool.
The scanner refreshes earlier Windows metadata policies on rescan. It can
retain readable fields with a partial EXIF warning. A malformed ICC profile
can prevent preview generation while the camera tags remain available.
Windows converts compatible RGB and grayscale profiles up to 4 MiB to sRGB
for derived images, preserving alpha. Generated checks include sRGB, Display
P3, Adobe RGB and gamma grayscale. CMYK and mismatched profiles can fail.
macOS keeps the ImageIO and ColorSync file path and reads the additional
camera fields through the packaged ExifTool adapter.

## Evidence and reproduction

Pinned camera provenance and checksums live in
[camera-fixtures.json](../scripts/formats/camera-fixtures.json). The
[format runner](../scripts/formats/run.py), [native format suite](../tests/formats/native.e2e.mjs)
and [worker code](../crates/core/src/media) define executable coverage.
Use generated/pinned fixtures, never personal originals.

The [archived format report](changelog/2026-11-09/docs/FORMAT_SUPPORT.md) and
[implementation history](changelog/2026-11-09/docs/IMPLEMENTATION_LOG.md) retain
exact artifact hashes, source manifests, failures and per-camera results.
Those are historical results for their recorded inputs, not new-head passes.
