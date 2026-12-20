#![cfg(feature = "ffmpeg-probe")]

use std::{fs, process::Output, time::Duration};
use stillharbour_core::{media::MAX_INPUT_BYTES, rendition::read_frame};
use tokio::process::Command;

async fn run(bytes: &[u8], mode: &str) -> Output {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("private-fixture");
    fs::write(&path, bytes).unwrap();
    let mut command = Command::new(env!("CARGO_BIN_EXE_stillharbour-media-worker"));
    command
        .arg(mode)
        .env_clear()
        .env(
            "PATH",
            std::path::Path::new(env!("STILLHARBOUR_FFMPEG_SDK")).join("bin"),
        )
        .current_dir(dir.path())
        .stdin(fs::File::open(&path).unwrap())
        .kill_on_drop(true);
    let output = tokio::time::timeout(Duration::from_secs(12), command.output())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(fs::read(path).unwrap(), bytes);
    assert!(output.stderr.is_empty());
    output
}

const HEVC: &[u8] = include_bytes!("fixtures/generated-hevc.mov");
const MKV: &[u8] = include_bytes!("fixtures/generated-avc.mkv");
const WEBM: &[u8] = include_bytes!("fixtures/generated-vp9.webm");

#[tokio::test]
async fn generated_clips_have_real_frames_and_typed_metadata() {
    for (bytes, codec, width, height) in [
        (HEVC, "HEVC", 64, 48),
        (MKV, "H.264", 64, 48),
        (WEBM, "VP9", 640, 480),
    ] {
        let probe = run(bytes, "--fixture-ffmpeg-metadata").await;
        assert!(probe.status.success(), "{codec}: {probe:?}");
        let tags: serde_json::Value = serde_json::from_slice(&probe.stdout).unwrap();
        assert_eq!(tags[0]["VideoCodec"], codec);
        assert_eq!(tags[0]["ImageWidth"], width);
        assert_eq!(tags[0]["ImageHeight"], height);
        assert_eq!(tags[0]["StillharbourMetadataPolicy"], "ffmpeg-fixture-v1");
        let frame = run(bytes, "--fixture-ffmpeg-poster").await;
        assert!(frame.status.success(), "{codec}: {:?}", frame.status);
        let report = read_frame(&frame.stdout, 256).unwrap();
        assert!((1..=MAX_INPUT_BYTES).contains(&report.input_read_bytes));
        let image = image::load_from_memory(&report.png).unwrap().into_rgb8();
        assert_eq!((report.source_width, report.source_height), (width, height));
        assert_eq!(image.dimensions(), (width.min(256), height.min(192)));
        assert!(image.pixels().any(|p| p[0] > 150 && p[1] < 100));
        assert!(image.pixels().any(|p| p[2] > 150 && p[0] < 100));
    }
}

#[tokio::test]
async fn truncated_or_unapproved_input_returns_no_frame_or_private_diagnostic() {
    for bytes in [
        &HEVC[..24],
        &MKV[..24],
        &WEBM[..24],
        b"#EXTM3U\nprivate-fixture",
    ] {
        let probe = run(bytes, "--fixture-ffmpeg-metadata").await;
        assert_eq!(probe.status.code(), Some(1));
        let error: serde_json::Value = serde_json::from_slice(&probe.stdout).unwrap();
        assert!(!error.to_string().contains("private"));
        assert!(error["message"].is_string());
        let frame = run(bytes, "--fixture-ffmpeg-poster").await;
        assert!(frame.status.success());
        assert!(read_frame(&frame.stdout, 256).is_err());
    }
}
