# ADR 0100 — Read-only video playback in the large viewer

Accepted for implementation on 2026-12-20. Platform qualification remains open.

## Context

The gallery uses [cached posters](ADR-0099-video-posters.md). Playing a
large movie requires seeking to its index and media samples without buffering
the whole file or exposing a filesystem path to the renderer.

## Decision

Use the desktop webview's media element and native controls. Start paused.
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

The ordinary build adds no transcoder, general file service or external player
permission. Playback and audio depend on the installed desktop media engine.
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
