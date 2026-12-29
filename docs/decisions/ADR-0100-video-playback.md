# ADR 0100 — Read-only video playback in the large viewer

Accepted for implementation on 2026-12-20. Platform qualification remains open.

## Context

The gallery uses [cached posters](ADR-0099-video-posters.md). Playing a
large movie requires seeking to its index and media samples without buffering
the whole file or exposing a filesystem path to the renderer.

## Decision

Use the desktop webview's media element and native controls. Start playback
when the user opens a video. All players share the native viewer's full screen
state and Escape behavior. Hide navigation and panels in full screen.
Keep its source stable across poster, Info and filmstrip updates. Release it
when leaving the item. Use the cached poster and an explicit retry action
when the decoder cannot play the original.

Restrict the playback scheme to media loads in the main webview. Accept GET
and HEAD for a catalog ID, revision and policy. Admit only present videos
with a successful track probe and an online or scanning root. Check native
containment, the container signature, handle revision and current catalog
identity before returning bytes. Cap reads at 2 MiB per request and four
concurrent admissions, subject to the existing volume scheduler and catalog
maintenance barrier. Support single ranges, including suffix requests, and
return an empty error for invalid requests. Disable response caching.

## Consequences

The ordinary build adds no transcoder or general file service. Direct
playback and audio depend on the installed desktop media engine.
After a failed load, the viewer checks current source authorization again
and explains whether the original is reachable. The separate
[fixture evaluation](ADR-0103-video-compatibility.md) uses a different
policy for temporary bytes and cannot authorize original playback.
A poster may still be available for an unsupported codec. Test playback and
seeking with the [generated desktop fixture](../../tests/desktop/media-previews.e2e.mjs).
Qualify each packaged platform separately, including audio and fullscreen.

The Windows instrumented desktop test on 2026-12-20 played, paused and
sought through the generated H.264 MP4 with a muted AAC track. Opening Info
kept the seek position. WebView2 could not play the Motion JPEG AVI and
showed its poster, details and retry action. The fixture check confirmed
that the three original files remained unchanged. A second instrumented
probe verified fullscreen entry and exit, volume adjustment and audio
decoding. Audible output and macOS playback still require verification.

## AVI fallback, 2026-12-28

After a failed direct load and successful availability check, the default
viewer can display individual JPEG samples from a complete single-RIFF AVI.
Reuse the seekable RIFF reader with its 4,096 read limit. Cache offsets for
one asset and revision, and recheck catalog identity, root, header and file
revision on each request. Return at most 12 frames and 2 MiB of compressed
JPEG data per batch. The viewer advances using the stream frame rate and
discards its batch on navigation. No derived movie or persistent copy is
created. This fallback is video only. Show a notice for audio chunks.

For other AVI codecs or sound, the [Windows worker](../../src-tauri/src/avi_worker.rs)
can load an installed LibVLC 3 runtime from Program Files. Start one supervised
child with a checked read-only file handle and a fixed AVI demuxer. The
worker receives bounded playback commands, draws into memory and returns
at most one 960 × 540 RGBA frame per response. Recheck the source while
polling. Stop on navigation, catalog change, invalid response, timeout or
shutdown. This process boundary contains decoder crashes. It does not
provide a security sandbox or guarantee support for every AVI.

Only **Open with → VLC** starts a separate player. Use the fixed installation
location, a verified read-only video handle and the matching AVI or MP4
demuxer. Disable network metadata lookup, subtitle discovery and instance
reuse. Pause inline playback after launch. The external window then has
its own lifetime. No executable is bundled or downloaded.
The FFmpeg experiment and packaged qualification gates remain separate.

## Video support notification and picture controls, 2026-12-29

A typed foundation request checks the standard external player location.
On Windows a separate worker checks the installed 64-bit VLC 3 runtime,
callback symbols and fixed decoder, demuxer, scaling and output plug-ins.
It accepts no path or media input. Allow one check at a time, use the same
restricted DLL search as playback and stop after five seconds. Treat probe
errors and timeouts as unknown. Never load VLC in the catalog process.

The gallery and viewer share one result for the session. A recheck replaces
it. The WebView reports its own MP4 playback capabilities independently.
These signals provide guidance. They never override a playback attempt or a
source availability error. Only a deliberate action and native confirmation
can open the VideoLAN website. Stillharbour installs no codecs.

The native video element handles picture clicks while retaining its own
controls. The AVI picture buttons reuse the existing pause, resume and replay
actions. Keep the transport controls outside the picture target.
