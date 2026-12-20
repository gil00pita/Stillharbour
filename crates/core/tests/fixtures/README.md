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
encoded frames. For the fixed SDR pixel references use the following filter
with the pinned Windows SDK and output the first frame as `rgb24`. For HLG
change `tin=16` to `tin=18`. For thumbnails use `w=32:h=24`. Sample
positions and byte tolerances are in [the worker test](../ffmpeg_probe.rs).
These values check a fixed tone mapping policy, without qualifying any display.

```text
zscale=w=128:h=96:pin=2020:min=2020_ncl:tin=16:rin=limited:t=linear:p=709:m=gbr:r=full:npl=100,format=gbrpf32le,tonemap=tonemap=hable:desat=0:peak=10,zscale=t=iec61966-2-1:p=709:m=gbr:r=full:dither=ordered,format=gbrp
```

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

## Playback and camera containers

Using the [Windows fixture SDK](../../../../docs/DEPENDENCIES.md#ffmpeg-fixture-sdk)
in a scratch directory with a copy of `generated-playback.mp4`, run the
following commands. The source contains two synthetic frames and a 440 Hz
tone. VOB and MPG use 25 frames per second. ProRes carries explicit BT.709
tags. These commands refuse to overwrite an existing output.

```sh
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -c copy generated-remux.mkv
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -c:v libvpx-vp9 -c:a libopus -b:a 32k generated-opus.webm
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -c copy -f mpegts -mpegts_m2ts_mode 0 generated-camera.mts
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -c copy -f mpegts -mpegts_m2ts_mode 1 generated-camera.m2ts
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -an -r 25 -c:v mpeg2video -f mpeg generated-mpeg.mpg
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -an -r 25 -c:v mpeg2video -f vob generated-dvd.vob
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -an -c:v wmv2 -f asf generated-wmv.wmv
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -an -c:v mpeg4 generated-mpeg4.avi
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -an -c:v prores_ks -profile:v 2 -pix_fmt yuv422p10le -bsf:v prores_metadata=color_primaries=bt709:color_trc=bt709:colorspace=bt709 -movflags +write_colr generated-prores.mov
ffmpeg -nostdin -v error -n -i generated-playback.mp4 -threads 1 -bitexact -c copy -f flv generated-flash.flv
```

| Fixture               | SHA-256                                                            |
| --------------------- | ------------------------------------------------------------------ |
| generated-remux.mkv   | `de06a73976410af0112318a7b3973c4edd94b70e2318a1e6c6ad6969b2dd8c8c` |
| generated-opus.webm   | `38fbc406414347605b5e2e8d442f90c5f845b868df8368a1569243262ec84a0f` |
| generated-camera.mts  | `880d9f5295c65f3c7cefb29453e1b1ad94295e69c75e21d17d54360df922e179` |
| generated-camera.m2ts | `2f0d3e9b22d6a0d1426837e38f9d39464c3def1570cbddeedb42e86a811742b2` |
| generated-mpeg.mpg    | `a123b6110bf45a5a4fa0cf7100ad45c145617b51dbab4d221889b380350d7e38` |
| generated-dvd.vob     | `439334ac775112c65970643defcd62d37df141bd2990b7fc2bdf23e23b792656` |
| generated-wmv.wmv     | `8771d626284a8f56e66aaf2f5a8cdf6f867d88d8e531b2885288894a1e6f5341` |
| generated-mpeg4.avi   | `1e1682bb17581d85704b76f5fdf13baac7bce942dbbc48c08d18b0670d76a735` |
| generated-prores.mov  | `b24e4fe6da17224ca72912442fc47161b321c08f610c09cb1679aa4ee4f7f2f6` |
| generated-flash.flv   | `5cb990f99a408b3dd316da048fb72c7b077a35b700df90fe1438b966c766c576` |
