# Generated test patterns

The original three clips are synthetic two-frame 64 × 48 test patterns. The playback
MP4 includes a 440 Hz AAC track. The other clips are silent. The desktop
fixture inserts a 3 MiB padding box before the playback clip’s final movie
index to exercise seeking. Production has no dependency on FFmpeg.

Reproduce with the Windows x86-64 FFmpeg 7.1 essentials build from the
`imageio-ffmpeg==0.6.0` wheel. The generator reports GCC 14.2.0 and GPL
configuration with libx264 and libx265. Generator SHA-256 is
`2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3`.
Use an empty temporary destination. The commands refuse to overwrite files.

```sh
ffmpeg -n -f lavfi -i testsrc2=size=64x48:rate=2:duration=1 -an -c:v libx264 -pix_fmt yuv420p -threads 1 -metadata creation_time=2020-02-29T12:34:56Z generated-avc.mp4
ffmpeg -n -f lavfi -i testsrc2=size=64x48:rate=2:duration=1 -f lavfi -i sine=frequency=440:duration=1 -c:v libx264 -pix_fmt yuv420p -threads 1 -c:a aac -b:a 32k -metadata creation_time=2020-02-29T12:34:56Z generated-playback.mp4
ffmpeg -n -f lavfi -i testsrc2=size=64x48:rate=2:duration=1 -an -c:v mjpeg -threads 1 generated-mjpeg.avi
```

| Fixture                | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| generated-avc.mp4      | `2e782cd79059aa3863310f3908d8e956475f4077df1132fcac2446783e0ec4f9` |
| generated-playback.mp4 | `673517c5f48fd4d9db0b85e60dc904cdc28ecb3041c68a8b3b6fed3c745a954c` |
| generated-mjpeg.avi    | `238ef0cea45132805761c961aaec5e863082e16dbaa22d313f1d3a8fd6434a42` |

## HEVC Main 10

Use the same pinned 7.1 generator for these three silent 128 × 96 clips.
They use the same test pattern with different transfer signals in the
encoded frames. The PQ and HLG cases test recognition and preview refusal.
They do not measure HDR rendering accuracy.

```sh
ffmpeg -nostdin -v error -n -f lavfi -i testsrc2=size=128x96:rate=2:duration=1 -an -c:v libx265 -pix_fmt yuv420p10le -threads 1 -x265-params pools=none:frame-threads=1:log-level=error:colorprim=1:transfer=1:colormatrix=1 -color_trc 1 -colorspace 1 -color_primaries 1 -movflags +write_colr -tag:v hvc1 -bitexact generated-main10-bt709.mov
ffmpeg -nostdin -v error -n -f lavfi -i testsrc2=size=128x96:rate=2:duration=1 -an -c:v libx265 -pix_fmt yuv420p10le -threads 1 -x265-params pools=none:frame-threads=1:log-level=error:colorprim=9:transfer=16:colormatrix=9 -color_trc 16 -colorspace 9 -color_primaries 9 -movflags +write_colr -tag:v hvc1 -bitexact generated-main10-smpte2084.mov
ffmpeg -nostdin -v error -n -f lavfi -i testsrc2=size=128x96:rate=2:duration=1 -an -c:v libx265 -pix_fmt yuv420p10le -threads 1 -x265-params pools=none:frame-threads=1:log-level=error:colorprim=9:transfer=18:colormatrix=9 -color_trc 18 -colorspace 9 -color_primaries 9 -movflags +write_colr -tag:v hvc1 -bitexact generated-main10-arib-std-b67.mov
```

| Fixture                           | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| generated-main10-bt709.mov        | `6acd3b19bd76d9c8479431659dda36907a6ea6b22a00dcac22a3aab1cf1e362c` |
| generated-main10-smpte2084.mov    | `f3c5711a5111dc14bf75130e753ea25ed27aa745ed89528f069e27ed372ad870` |
| generated-main10-arib-std-b67.mov | `6a1c5faa4d71a03b8f4954a6c0322421eb05957af5f7232a3a0152298418f7a1` |

## Mobile and FFmpeg fixtures

Use the [pinned generator](../../../../docs/DEPENDENCIES.md#ffmpeg-fixture-sdk)
and a copy of the generated AVC clip in an empty temporary directory.
The MKV muxer can choose new segment identifiers on each run. The hashes
below identify the checked-in fixtures.

```sh
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -c copy -f ipod generated-avc.m4v
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -c copy -f 3gp generated-avc.3gp
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -c copy -f 3g2 generated-avc.3g2
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -c copy -f matroska generated-avc.mkv
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -an -c:v libkvazaar -kvazaar-params threads=1 -tag:v hvc1 -bitexact generated-hevc.mov
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -an -vf scale=640:480 -c:v libkvazaar -kvazaar-params threads=1 -tag:v hvc1 -bitexact generated-landscape-hevc.mp4
ffmpeg -nostdin -v error -n -display_rotation 90 -i generated-landscape-hevc.mp4 -map 0:v:0 -c copy -tag:v hvc1 -metadata creation_time=2020-02-29T12:34:56Z -bitexact generated-portrait-hevc.mp4
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -an -vf scale=640:480 -c:v libvpx-vp9 -threads 1 -bitexact generated-vp9.webm
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -an -c:v libvpx -threads 1 -bitexact generated-vp8.webm
ffmpeg -nostdin -v error -n -i generated-avc.mp4 -an -c:v libaom-av1 -cpu-used 8 -threads 1 -bitexact generated-av1.webm
ffmpeg -nostdin -v error -n -i generated-hevc.mov -map 0:v:0 -c copy -bitexact generated-hevc.mkv
```

The landscape HEVC MP4 is an intermediate file. The portrait MP4 retains
640 × 480 coded pixels and carries a 90° counterclockwise display matrix.

| Fixture                     | SHA-256                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| generated-avc.m4v           | `476cb663932d6fc629693db7692c0f65d25930293cb8155cad3424b577cff701` |
| generated-avc.3gp           | `2139f12d95a87e2497c5e06bf0b9279e4b50dfeba286711cc376462cc0b670f6` |
| generated-avc.3g2           | `189e4fd5d9f558cfe204e3a0dcf36b89d8eca69801fc3e69f8d5f43e91dd1d87` |
| generated-avc.mkv           | `b3948a0b6264874c13faa8f867b31a1b2f2653e8d2306da498e60509f9096879` |
| generated-hevc.mov          | `121c2a906cfadf31cfd1ad377be3d45875eab8e92429a6f6a6f3b41894bd4cee` |
| generated-portrait-hevc.mp4 | `99907ee453f18f37e11b9b96f1bbe7a4f2fbc8fad2cc88dfc2fc349161c58ac8` |
| generated-vp9.webm          | `c25b6ea89081c85698cc39aac4857b50b7626cc80ae2db05ac9f76b7f0413bdf` |
| generated-vp8.webm          | `84bef73c0d43edb6a229255081a00f7632ebc6a0a280cc76b8da938da111ba2d` |
| generated-av1.webm          | `ff3a62ba1ce7b38c76f22d86c0d3b350c64e138a5c5dc1cd3d22fb5e871a5789` |
| generated-hevc.mkv          | `fd479ef9e07a0c676d23265c5d5197c34e907e0a20c1b7314c71013e282c094a` |
