# Generated test patterns

Both clips are synthetic, silent, two-frame 64 × 48 test patterns. The test
feature embeds these files for the disposable desktop fixture. Production has
no dependency on FFmpeg.

Reproduce with the Windows x86-64 FFmpeg 7.1 essentials build from the
`imageio-ffmpeg==0.6.0` wheel. The generator reports GCC 14.2.0 and GPL
configuration with libx264. Generator SHA-256 is
`2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3`.
Use an empty temporary destination. The commands refuse to overwrite files.

```sh
ffmpeg -n -f lavfi -i testsrc2=size=64x48:rate=2:duration=1 -an -c:v libx264 -pix_fmt yuv420p -threads 1 -metadata creation_time=2020-02-29T12:34:56Z generated-avc.mp4
ffmpeg -n -f lavfi -i testsrc2=size=64x48:rate=2:duration=1 -an -c:v mjpeg -threads 1 generated-mjpeg.avi
```

| Fixture             | SHA-256                                                            |
| ------------------- | ------------------------------------------------------------------ |
| generated-avc.mp4   | `2e782cd79059aa3863310f3908d8e956475f4077df1132fcac2446783e0ec4f9` |
| generated-mjpeg.avi | `238ef0cea45132805761c961aaec5e863082e16dbaa22d313f1d3a8fd6434a42` |
