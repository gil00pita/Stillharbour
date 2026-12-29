# Dependencies and reviewed resources

The exact JavaScript and Rust graphs are pinned in
[package-lock.json](../package-lock.json) and [Cargo.lock](../Cargo.lock).
Direct declarations are in [package.json](../package.json),
[Cargo.toml](../Cargo.toml), [core](../crates/core/Cargo.toml) and
[shell](../src-tauri/Cargo.toml). Update declarations and lockfiles together.

## Main implementation dependencies

| Component                    | Repository pin         | Purpose                                                   |
| ---------------------------- | ---------------------- | --------------------------------------------------------- |
| Rust toolchain               | 1.99.1                 | rustfmt, Clippy and native compilation                    |
| Tauri / tauri-build / dialog | 2.12.7 / 2.7.6 / 2.8.4 | Desktop shell and native picker                           |
| React / React DOM            | 19.3.1                 | Renderer                                                  |
| Chakra UI / Emotion          | 3.37.0 / 11.14.0       | Component styling, semantic tokens and recipes            |
| Lucide React                 | 1.93.0                 | Bundled navigation, file type and control icons           |
| next-themes / Inter Variable | 0.4.6 / 5.3.2          | Local appearance and locally shipped fonts                |
| Vite / TypeScript            | 8.4.4 / 6.0.3          | Frontend build and strict types                           |
| MapLibre GL JS               | 6.22.0                 | Bundled-map and explicit satellite rendering              |
| rusqlite                     | 0.41.0                 | Bundled SQLite, backup API and query functions            |
| image                        | 0.25.10                | Baseline decoder with only JPEG/PNG/WebP features enabled |
| Tokio / ts-rs                | 1.54.2 / 12.0.1        | Native work orchestration and generated IPC types         |
| WebdriverIO / Tauri service  | 10.1.0 / 1.5.1         | Development-only native automation                        |
| yaml                         | 2.9.1                  | Parse Foundation and installer workflows in tests         |

The [viewer adapter](../src-tauri/src/viewer_actions.rs) uses the locked
image PNG codec, base64 0.22.1 and tempfile 3.27.0 for preview copies.
Windows uses windows 0.62.2 for WinRT OCR, personalization and Shell APIs.
macOS uses cc 1.14.0 to compile the local Objective-C adapter with ARC and
blocks, linking the system AppKit, Vision and Foundation frameworks.
No OCR model or new executable is bundled.

The [video worker](../crates/core/src/media/video.rs) uses mp4parse 0.17.0
(MPL-2.0) and rust_h264 0.6.1 (MIT or Apache-2.0). The pinned `dev-internals`
feature exposes the sequence header for checking coded size before decoding.
The debug profile optimizes that decoder. The [ICC adapter](../crates/core/src/media/color.rs)
uses moxcms 0.8.2 (BSD-3-Clause or Apache-2.0), already used by image. Sources
and checksums are pinned in Cargo.lock. No external video executable is shipped.
See [fixture provenance](../crates/core/tests/fixtures/README.md).

The [folder viewer adapter](../src-tauri/src/open_folder.rs) uses windows-sys
0.61.2 and dunce 1.0.5 on Windows, and objc2 0.6.5 with objc2-app-kit and
objc2-foundation 0.3.2 on macOS. These are direct uses of packages already
in Cargo.lock. The adapter invokes the system folder viewer without a new
renderer permission or an external helper binary.

Rust release builds use thin LTO and stripped symbols. Test fixture and workflow
features are nondefault; release preflight checks the resolved feature graph.
Do not install a second styling/state framework or change native helpers without
an explicit need and review.

[Lucide React](https://lucide.dev/guide/packages/lucide-react) ships locally
with its [ISC and Feather MIT notices](../public/licenses/lucide-react.txt).
Native select backgrounds use a [static chevron](../public/icons/lucide-chevron-down.svg).
When updating Lucide, regenerate it with React DOM's `renderToStaticMarkup`
on `createElement(ChevronDown, { size: 16, color: '#778190' })`.

## People worker

The exact npm pin [@vladmandic/face-api 1.7.15](https://github.com/vladmandic/face-api)
supplies the browser runtime, bundled TensorFlow.js 4.22.0, manifests and
three quantized weight files. Vite includes them in the worker loaded on
request. No model download, external helper or CSP change is required.
The same pin includes the [WebGL and CPU backends](https://www.tensorflow.org/js/guide/platform_environment).
Verify backend selection, the WebGL context check and weight disposal on
upgrades since the fork provides incomplete TypeScript runtime declarations.
Retain the [fork MIT notice](../public/licenses/face-api-MIT.txt),
[upstream MIT notice](../public/licenses/face-api-js-MIT.txt) and
[TensorFlow.js Apache license](../public/licenses/tensorflow-js-Apache-2.0.txt).
The npm integrity pin covers the full package. Review model provenance and
distribution terms before release.

| Weight in the package's model directory | SHA-256                                                            |
| --------------------------------------- | ------------------------------------------------------------------ |
| tiny_face_detector_model.bin            | `b7503ce7df31039b1c43316a9b865cab6a70dd748cc602d3fa28b551503c3871` |
| face_landmark_68_tiny_model.bin         | `b98e9f2f7da76f8a6dda9741a36ed485b224b889d552de2b2c1bb16217f67bfc` |
| face_recognition_model.bin              | `b413e420d6840b2775fba32008db6f3cddb07d485967fb42cfcf379c16a8c589` |

## Helper and data provenance

| Resource                      | Canonical inventory                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ExifTool 13.55                | [vendor/exiftool-manifest.json](../vendor/exiftool-manifest.json): exact reviewed files, hashes, runtime and Artistic/GPL license terms |
| restic 0.19.1 / rclone 1.75.2 | [vendor/backup-helper-manifest.json](../vendor/backup-helper-manifest.json): host-specific archives/executables, hashes and licenses    |
| Helper notices                | [vendor/backup-licenses](../vendor/backup-licenses) and [ExifTool notices](../vendor/exiftool)                                          |
| Font/appearance notices       | [public/licenses](../public/licenses)                                                                                                   |
| Natural Earth geometry        | [assets/maps/manifest.json](../assets/maps/manifest.json) and [license](../assets/maps/NATURAL_EARTH_LICENSE.md)                        |
| Local places                  | [assets/places/manifest.json](../assets/places/manifest.json)                                                                           |
| Optional NASA imagery         | [assets/maps/satellite-provider.json](../assets/maps/satellite-provider.json)                                                           |
| Owner mark                    | [assets/branding/stillharbour-logo.svg](../assets/branding/stillharbour-logo.svg)                                                       |

Prepare helpers with `node scripts/backup-helpers.mjs --download`, then verify
with `--check`. Build-time downloads use pinned checksums; application startup
does not download replacements. Do not trust PATH or silently substitute a
changed helper. ExifTool's system-Perl arrangement on macOS retains its
clean-machine/minimum-OS qualification limits.

## Advisory and distribution checks

CI runs `npm audit --audit-level=low` and pinned `cargo-audit 0.22.2` against the
locked graphs. Dependency-policy regressions validate reviewed npm overrides.
No historical zero-advisory count is a claim about a later registry database or
shipped package. Refresh advisory/license/resource review for actual release
artifacts and report informational or unsupported-platform warnings explicitly.

`npm run release:check` verifies the default dependency/features and reviewed
resources. It is a preflight, not signed/installed-package certification.
Earlier acquisition experiments and audit results are retained in the
[archived inventory](changelog/2026-11-09/docs/DEPENDENCIES.md).

The 2026-12-18 GitHub Foundation run found a critical Vite advisory in the
8.3.0–8.3.6 range. The lockfile now resolves Vite 8.4.4 and its compatible
Rolldown dependencies; the updated locked graph reports zero npm advisories.
The direct Vite-compatible ranges remain controlled by the pinned frontend
tooling declarations.

## 2026-11-27 package refresh

Refresh exact npm declarations (including development overrides), compatible Rust
pins and both lockfiles. Tauri stays on v2 and Chakra on v3; helper manifests,
feature gates and the Rust toolchain remain unchanged. The Inter 5.3.0 license
matches the shipped OFL notice byte for byte.

Retain Chakra 3.37.0: the attempted 3.38.0 update fails existing accessible
field-error and place-picker reopen/clear regressions. Review those upstream
interaction changes separately without weakening the assertions.

Keep TypeScript 6.0.3: typescript-eslint 8.74.0 declares support for TypeScript
`>=4.8.4 <6.1.0`, excluding TypeScript 7. Keep rusqlite 0.41.0 and notify 8.2.1;
newer incompatible release lines require separate catalog/SQLite and watcher
migration review. Retain npm 11.16.0 as the declared package manager.

The test tools now use jest-dom 8.0.0, jsdom 31.0.1 and Vitest 5.1.2. Reviewed
upstream changes: [jest-dom 8](https://github.com/testing-library/jest-dom/releases/tag/v8.0.0)
requires Vitest 5; [jsdom 31](https://github.com/jsdom/jsdom/releases/tag/v31.0.0)
changes its optional canvas backend, which this repository does not install.
The declared Node range now matches jsdom's existing minimum runtime requirement.
Overrides pin basic-ftp 6.2.6, glob 14.0.6, minimatch 11.0.9 and
Puppeteer browsers 3.3.0; run the existing extraction, cancellation and consumer
compatibility regressions after installation. See the implementation log for
fresh validation and outstanding native/CI coverage.

## 2026-12-14 package refresh

Refresh compatible npm/Rust direct pins and both lockfiles. This includes Inter
5.3.2 (unchanged OFL notice), React Virtual 3.15.0, MapLibre 6.22.0, jsdom 31.3.0,
Serde 1.0.230 (replacing yanked 1.0.229), serde_json 1.0.157, Tokio 1.54.2,
chrono 0.4.46, BLAKE3 1.8.9, SHA-256 0.11.3 and cc 1.14.0. Exact frontend
build/lint tool versions remain recorded in package.json.

Retain Tauri 2.12.7/build 2.7.6/dialog 2.8.4 and their current JS API/CLI pins:
Tauri 2.13.1's GTK 0.19 dependency conflicts with the available pinned
WebDriver plugin 1.5.1's GTK 0.18 native-link dependency. Do not drop native
automation or platform graph validation to force this update. Retain Chakra
3.37.0 based on the previous 3.38.0 regressions (the offered version is unchanged),
TypeScript 6.0.3 for typescript-eslint 8.75.0's peer range, and the existing
rusqlite, notify and windows-sys direct pins across incompatible release lines.
No toolchain, helper binary, original-file gate or default feature changes.

Update glob to 14.0.9, minimatch to 11.0.13 and Puppeteer browsers to 3.3.2.
The development graph additionally overrides css-what to 8.1.0 for its
[selector parsing/serialization fixes](https://github.com/fb55/css-what/releases/tag/v8.1.0).
Its ESM entry works with the declared Node range; dependency-policy tests exercise
Cheerio through the actual Tauri service's WebDriver dependency, including scoped,
escaped and positional selectors, raw rule-delimiter refusal and deep parser
round trips. Compatible cross-spawn/ws security updates are locked transitively.
See the implementation log for fresh outcomes and remaining advisory warnings.

## 2026-12-23 WebdriverIO parser dependencies

The test tooling pins parse5 8.1.1 for Cheerio and both parser adapters.
For callers requesting domutils 3, a private
[compatibility module](../scripts/domutils-compat/index.js) re-exports
domutils 4.1.2 and the `isTag` predicate from Cheerio's domhandler 5.0.3.
Cheerio's selector engine still uses that removed re-export. The application
does not import this module. Keep its package file with the root lockfile
when running `npm ci`. Remove the adapter when upstream supports the new API.

Run `npm audit --audit-level=low`, `npm ls domutils parse5 --all` and
`npm run test:release`. The dependency checks exercise selectors, traversal,
streamed Unicode HTML and serialization through WebdriverIO's Cheerio dependency. See the
[parse5 advisory](https://github.com/advisories/GHSA-wp8c-jm64-5g84) and
[domutils advisory](https://github.com/advisories/GHSA-42h4-gpjh-8xhf).

## 2026-12-16 semver advisory remediation

Refresh only the three transitive semver lock entries for
[GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6):
Babel core and compilation-target helpers resolve 6.3.2; WebdriverIO/session and
TypeScript-ESLint share 7.8.6. These are patched releases within existing consumer
ranges. Retain direct declarations and existing overrides; no new override or
major-version substitution is needed. Registry integrity hashes and ISC licenses
are recorded in the lockfile. Keep the low-severity audit threshold unchanged.

The dependency-policy suite resolves semver through the actual consumers, checks
ordinary Node/TypeScript and prerelease range semantics, and rejects crafted long
prefixes in disposable child processes with a ten-second timeout. This bounds a
regression's test hang; it is not a parser throughput or release-safety claim.
See the implementation log for fresh installation/audit/check outcomes and CI limits.

## Optional VLC runtime

The [Windows AVI worker](decisions/ADR-0100-video-playback.md) dynamically
loads the [LibVLC 3 video API](https://videolan.videolan.me/vlc-3.0/group__libvlc__media__player.html)
from the user's existing 64-bit VideoLAN installation in Program Files.
The catalog process never loads the decoder. Tested locally with VLC 3.0.23
and a generated MPEG-4 Part 2 AVI. A separate **Open with → VLC** action
uses the standard Windows or macOS installation. Neither path searches
PATH or uses a file association. Stillharbour does not download, bundle
or update VLC. The installed runtime, plugins and their licenses remain
separate from shipping resources. Packaged qualification remains open.

The Windows compatibility check initializes the installed runtime in a
separate worker with no media input. It verifies the VLC 3 ABI and loads
the fixed avcodec, MP4, AVI, swscale and vmem plug-ins. This check is
separate from the WebView’s advertised playback capabilities.

For HDR thumbnails the same worker requests three aligned 10-bit planes
through LibVLC video format callbacks. The [HEVC parser](https://docs.rs/oxideav-bitstream/0.0.7/oxideav_bitstream/hevc/)
from oxideav-bitstream 0.0.7 ([MIT](../public/licenses/oxideav-bitstream-MIT.txt))
reads bounded sequence parameters and supplemental information. Cargo.lock
pins the Rust package and checksum. No new native decoder is distributed.

## FFmpeg fixture SDK

Only the [Windows fixture probe](DEVELOPMENT.md#ffmpeg-fixture-probe) uses
this SDK. The [runner](../scripts/ffmpeg-probe.mjs) checks SHA-256
`3fb0f39d042aa5ad724ec7b32286dc25154c1b7843fa973cc46458648cdc022f`
for the [FFmpeg-Builds archive](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-20-12-53/ffmpeg-n8.1.4-43-gfc652537fd-win64-lgpl-shared-8.1.zip)
before extracting headers, import libraries and binaries. It uses Windows
x86-64 FFmpeg n8.1.4-43-gfc652537fd, built with GCC 16.2.0. The archive
contains the LGPL v3 license. The probe dynamically links avformat, avcodec,
avutil, avfilter and swscale, with swresample available for audio conversion.
The experiment uses zimg, OpenH264 and the AAC encoder. The pinned CLI and
ffprobe generate or inspect disposable test media. No SDK binary is committed
or shipped. Review third-party licenses and codec obligations separately
before distribution. The upstream build includes network functionality.
The worker limits input to custom I/O and refuses secondary opens. Shipping
requires a minimal build with networking disabled and a separate review.

| File             | SHA-256                                                            |
| ---------------- | ------------------------------------------------------------------ |
| avformat-62.dll  | `99fbaac35cd379b193c9c40367def34aac8c7fc6f1c73e0beea6ab45d24ea742` |
| avcodec-62.dll   | `f79d052a242a8da7670ac0525155552f43314a8392860e9e09b500f46ccd021e` |
| avfilter-11.dll  | `8543c75ba731391859beae80d4f8d32338291c941687f3f5f10222458a3a9105` |
| ffprobe.exe      | `7bee41e988c567bb9a840c4f04e55734057f61bb6a0af7ba9c9598a4fc6f2b0b` |
| avutil-60.dll    | `b0925bb303c84e74b6599ca03f28d6a1c44623c1001e360bfab91c65faae0c6a` |
| swscale-9.dll    | `819853bda8dcacb3608c77a23b8e5743134ea93b048add8022118d897ca901e1` |
| swresample-6.dll | `b1abda89af11b67ec03a77b7a4a030adb0a62cc2a94063ebfb1841e4be2e8487` |
| ffmpeg.exe       | `5eab5c1379f111330944e77d631aaabac3f63b9b502857c221741bd2a12f4247` |

<details>
<summary>Upstream build configuration</summary>

```text
--prefix=/ffbuild/prefix --pkg-config-flags=--static --pkg-config=pkg-config --cross-prefix=x86_64-w64-mingw32- --arch=x86_64 --target-os=mingw32 --enable-version3 --disable-debug --enable-shared --disable-static --disable-w32threads --enable-pthreads --enable-iconv --enable-zlib --enable-libxml2 --enable-libvmaf --enable-fontconfig --enable-libharfbuzz --enable-libfreetype --enable-libfribidi --enable-lcms2 --enable-vulkan --enable-libshaderc --enable-libdav1d --enable-libvorbis --enable-librav1e --enable-librsvg --disable-libxcb --disable-xlib --disable-libpulse --enable-gmp --enable-lzma --enable-liblcevc-dec --enable-opencl --enable-amf --enable-libaom --disable-avisynth --enable-chromaprint --disable-libdavs2 --disable-libdvdread --disable-libdvdnav --disable-libfdk-aac --enable-ffnvcodec --enable-cuda-llvm --disable-frei0r --enable-libgme --enable-libkvazaar --enable-libaribb24 --enable-libaribcaption --enable-libass --enable-libbluray --enable-libjxl --enable-libmp3lame --enable-libopus --enable-libplacebo --enable-librist --enable-libssh --enable-libtheora --enable-libvpx --enable-libwebp --enable-libzmq --enable-lv2 --enable-libvpl --enable-openal --enable-liboapv --enable-libopencore-amrnb --enable-libopencore-amrwb --enable-libopenh264 --enable-libopenjpeg --enable-libopenmpt --disable-librubberband --enable-schannel --enable-sdl2 --enable-libsnappy --enable-libsoxr --enable-libsrt --enable-libsvtav1 --enable-libtwolame --enable-libuavs3d --disable-libdrm --enable-vaapi --enable-vapoursynth --disable-libvidstab --enable-libvvenc --disable-whisper --disable-libx264 --disable-libx265 --disable-libxavs2 --disable-libxvid --enable-libzimg --disable-libzvbi --extra-cflags=-DLIBTWOLAME_STATIC --extra-cxxflags= --extra-libs=-lgomp --extra-ldflags=-pthread --extra-ldexeflags= --cc=x86_64-w64-mingw32-gcc --cxx=x86_64-w64-mingw32-g++ --ar=x86_64-w64-mingw32-gcc-ar --ranlib=x86_64-w64-mingw32-gcc-ranlib --nm=x86_64-w64-mingw32-gcc-nm --extra-version=20261220
```

</details>

## Desktop sharing

The desktop package directly pins Hyper 1.13.1 (HTTP/1 server), hyper-util
0.1.22 (Tokio adapter), http-body-util 0.1.5 (bounded response bodies) and
subtle 2.6.1 (secret comparison). The desktop also directly pins the
already locked ring 0.17.14 for an ephemeral HMAC-SHA256 verifier using
the operating system random source. Its native code uses the existing Cargo
build and target-specific toolchain. No standalone binary is added.
It enables Tokio networking and the image JPEG and PNG decoders and JPEG encoder. All were already locked in Cargo.lock. TLS termination belongs
to an owner-managed proxy and no proxy or key is distributed. See
[ADR 0110](decisions/ADR-0110-desktop-sharing.md).

## Mobile receiver development dependencies

The Windows and macOS test target in `crates/core/Cargo.toml` pins Axum
0.8.9, Tower 0.5.3, Hyper 1.13.1, hyper-util 0.1.22, Base64 0.22.1,
tokio-rustls 0.26.6, rustls-platform-verifier 0.7.1, rcgen 0.14.12 and
subtle 2.6.1. It uses workspace Tokio with network and signal support.
Cargo.lock records the package checksums. HTTP routing, body parsing,
platform TLS verification and generated test identities stay in test code.
Rustls and rcgen use AWS-LC. Building the native test provider requires
CMake and a compatible C toolchain. No TLS server executable or certificate
is shipped. See the [development probe](DEVELOPMENT.md#mobile-https-development-probe)
and [ADR 0107](decisions/ADR-0107-immich-server.md).
