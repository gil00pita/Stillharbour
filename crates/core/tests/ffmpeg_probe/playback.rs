use super::*;
use std::path::Path;

pub(super) struct Clip {
    pub name: &'static str,
    pub bytes: &'static [u8],
    pub container: &'static str,
    pub codec: &'static str,
    pub audio: Option<&'static str>,
}

macro_rules! clip {
    ($name:literal, $container:literal, $codec:literal, $audio:expr) => {
        Clip {
            name: $name,
            bytes: include_bytes!(concat!("../fixtures/generated-", $name)),
            container: $container,
            codec: $codec,
            audio: $audio,
        }
    };
}

pub(super) const CLIPS: &[Clip] = &[
    clip!("camera.mts", "MPEG-TS", "H.264", Some("AAC")),
    clip!("camera.m2ts", "M2TS", "H.264", Some("AAC")),
    clip!("dvd.vob", "MPEG-PS", "MPEG-2", None),
    clip!("mpeg.mpg", "MPEG-PS", "MPEG-2", None),
    clip!("flash.flv", "FLV", "H.264", Some("AAC")),
    clip!("mpeg4.avi", "AVI", "MPEG-4 Part 2", None),
    clip!("prores.mov", "MOV", "ProRes", None),
    clip!("wmv.wmv", "ASF", "WMV2", None),
    clip!("opus.webm", "WebM", "VP9", Some("Opus")),
    clip!("remux.mkv", "MKV", "H.264", Some("AAC")),
];

#[tokio::test]
async fn metadata_and_posters_are_independent_of_playback() {
    for clip in CLIPS {
        let reply = run(clip.bytes, "--video-metadata-file-v1").await;
        assert!(reply.status.success(), "{}", clip.name);
        let tags: serde_json::Value = serde_json::from_slice(&reply.stdout).unwrap();
        let tag = &tags[0];
        assert_eq!(tag["FileType"], clip.container);
        assert_eq!(tag["VideoCodec"], clip.codec);
        assert_eq!(tag["AudioCodec"].as_str(), clip.audio);
        if matches!(clip.container, "MPEG-TS" | "M2TS" | "MPEG-PS") {
            assert!(tag.get("Duration").is_none());
        }
        let frame = rendition(clip.bytes, 256).await.unwrap();
        assert_eq!((frame.source_width, frame.source_height), (64, 48));
    }
}

// Only run the pinned SDK tools against disposable generated test files.
// The shipping application never invokes these programs.
async fn inspect(tool: &str, args: &[&str], path: &Path, output: &[&str]) -> Vec<u8> {
    let command = Path::new(env!("STILLHARBOUR_FFMPEG_SDK"))
        .join("bin")
        .join(tool);
    let reply = tokio::time::timeout(
        Duration::from_secs(12),
        Command::new(command)
            .args(["-v", "error", "-protocol_whitelist", "file"])
            .args(args)
            .arg("-i")
            .arg(path)
            .args(output)
            .kill_on_drop(true)
            .output(),
    )
    .await
    .unwrap()
    .unwrap();
    assert!(
        reply.status.success() && reply.stderr.is_empty(),
        "{:?}",
        reply.stderr
    );
    reply.stdout
}

#[tokio::test]
async fn seek_and_decode_generated_mp4_copies_without_losing_sound_or_reencoding_compatible_tracks()
{
    let dir = tempfile::tempdir().unwrap();
    let short = [
        ("hevc", HEVC),
        ("av1", AV1),
        ("vp8", VP8),
        ("vp9", WEBM),
        ("avc", MKV),
        ("hevc-mkv", HEVC_MKV),
        ("portrait", PORTRAIT),
        ("bt709", MAIN10),
        (
            "mjpeg",
            include_bytes!("../fixtures/generated-mjpeg.avi").as_slice(),
        ),
    ];
    for (name, bytes, sound) in CLIPS
        .iter()
        .map(|c| (c.name, c.bytes, c.audio.is_some()))
        .chain(short.map(|(n, b)| (n, b, false)))
    {
        let output = run(bytes, "--fixture-ffmpeg-playback").await;
        assert!(output.status.success(), "{name}");
        let path = dir.path().join(format!("{name}.mp4"));
        fs::write(&path, output.stdout).unwrap();
        let probe = inspect(
            "ffprobe.exe",
            &[
                "-count_frames",
                "-show_entries",
                "stream=codec_name,duration,nb_read_frames",
                "-of",
                "json",
            ],
            &path,
            &[],
        )
        .await;
        let report: serde_json::Value = serde_json::from_slice(&probe).unwrap();
        let tracks = report["streams"].as_array().unwrap();
        assert_eq!(tracks.len(), if sound { 2 } else { 1 }, "{name}");
        assert_eq!(tracks[0]["codec_name"], "h264");
        assert_eq!(
            tracks[0]["nb_read_frames"],
            if matches!(name, "mpeg.mpg" | "dvd.vob") {
                "25"
            } else {
                "2"
            },
            "{name}"
        );
        let duration: f64 = tracks[0]["duration"].as_str().unwrap().parse().unwrap();
        assert!((duration - 1.).abs() < 0.01, "{name}: {duration}");
        let seek = inspect(
            "ffmpeg.exe",
            &["-ss", "0.4"],
            &path,
            &[
                "-an",
                "-frames:v",
                "1",
                "-pix_fmt",
                "gray",
                "-f",
                "rawvideo",
                "pipe:1",
            ],
        )
        .await;
        assert!(
            seek.len() >= 64 * 48 && seek.iter().any(|v| *v > 100),
            "{name}"
        );
        if sound {
            assert_eq!(tracks[1]["codec_name"], "aac");
            let pcm = inspect(
                "ffmpeg.exe",
                &[],
                &path,
                &["-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"],
            )
            .await;
            let samples: Vec<_> = pcm
                .as_chunks::<2>()
                .0
                .iter()
                .map(|v| i16::from_le_bytes([v[0], v[1]]))
                .collect();
            assert!((7800..8800).contains(&samples.len()));
            let cycles = samples[1000..7000]
                .windows(2)
                .filter(|v| v[0] < 0 && v[1] >= 0)
                .count();
            assert!((326..=334).contains(&cycles), "{name}: {cycles}");
        }
        if name == "remux.mkv" {
            let source = dir.path().join(name);
            fs::write(&source, bytes).unwrap();
            for channel in ["0:v", "0:a"] {
                let hash = ["-map", channel, "-c", "copy", "-f", "hash", "pipe:1"];
                // MP4 edits trim the final AAC padding sample on presentation.
                // Hash all stored packets here and check normal decoded PCM above.
                assert_eq!(
                    inspect("ffmpeg.exe", &[], &source, &hash).await,
                    inspect("ffmpeg.exe", &["-ignore_editlist", "1"], &path, &hash).await
                );
            }
        }
    }
}

#[tokio::test]
async fn rejected_copies_never_publish_partial_bytes() {
    for input in [PQ, HLG, &HEVC[..100], &WEBM[..10], b"not a video"] {
        let response = run(input, "--fixture-ffmpeg-playback").await;
        assert!(!response.status.success() && response.stdout.is_empty());
    }
    let mut large = MKV.to_vec();
    large.resize(MAX_INPUT_BYTES as usize + 1, 0);
    let response = run(&large, "--fixture-ffmpeg-playback").await;
    assert!(!response.status.success() && response.stdout.is_empty());
}
