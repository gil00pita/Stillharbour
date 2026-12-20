#![cfg(feature = "ffmpeg-probe")]

#[cfg(windows)]
#[path = "ffmpeg_probe/catalog.rs"]
mod catalog;

use std::{fs, process::Output, time::Duration};
use stillharbour_core::{media::MAX_INPUT_BYTES, rendition::read_frame};
use tokio::process::Command;

async fn run(bytes: &[u8], mode: &str) -> Output {
    run_with_args(bytes, &[mode]).await
}

async fn run_with_args(bytes: &[u8], args: &[&str]) -> Output {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("private-fixture");
    fs::write(&path, bytes).unwrap();
    let mut command = Command::new(env!("CARGO_BIN_EXE_stillharbour-media-worker"));
    command
        .args(args)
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
const PORTRAIT: &[u8] = include_bytes!("fixtures/generated-portrait-hevc.mp4");
const MKV: &[u8] = include_bytes!("fixtures/generated-avc.mkv");
const WEBM: &[u8] = include_bytes!("fixtures/generated-vp9.webm");

fn with_matrix(values: [i32; 5]) -> Vec<u8> {
    let mut clip = PORTRAIT.to_vec();
    let offset = clip.windows(4).position(|b| b == b"tkhd").unwrap() + 44;
    for (dst, n) in clip[offset..].as_chunks_mut::<4>().0.iter_mut().zip(values) {
        *dst = n.to_be_bytes();
    }
    clip
}

async fn rendition(
    bytes: &[u8],
    edge: u32,
) -> stillharbour_core::domain::Result<stillharbour_core::media::MediaReport> {
    let frame = run_with_args(bytes, &["--media-worker-file-v2", &edge.to_string(), "11"]).await;
    assert!(frame.status.success());
    read_frame(&frame.stdout, edge)
}

#[tokio::test]
async fn gallery_and_viewer_tiers_apply_only_exact_quarter_turns_once() {
    use image::imageops::{rotate90, rotate180, rotate270};
    let landscape = with_matrix([65536, 0, 0, 0, 65536]);
    let report = rendition(&landscape, 256).await.unwrap();
    assert!(!report.orientation_applied);
    let pixels = image::load_from_memory(&report.png).unwrap().into_rgba8();
    for (bytes, expected) in [
        (PORTRAIT.to_vec(), rotate270(&pixels)),
        (with_matrix([0, 65536, 0, -65536, 0]), rotate90(&pixels)),
        (with_matrix([-65536, 0, 0, 0, -65536]), rotate180(&pixels)),
    ] {
        let frame = rendition(&bytes, 256).await.unwrap();
        assert!(frame.orientation_applied);
        assert_eq!(
            image::load_from_memory(&frame.png).unwrap().into_rgba8(),
            expected
        );
    }
    for (edge, expected) in [
        (32, (24, 32)),
        (512, (384, 512)),
        (1024, (480, 640)),
        (2048, (480, 640)),
    ] {
        let frame = rendition(PORTRAIT, edge).await.unwrap();
        assert_eq!((frame.source_width, frame.source_height), (640, 480));
        assert_eq!((frame.thumbnail_width, frame.thumbnail_height), expected);
        assert!((1..=MAX_INPUT_BYTES).contains(&frame.input_read_bytes));
    }
    for matrix in [[-65536, 0, 0, 0, 65536], [65536, 1024, 0, 0, 65536]] {
        assert!(rendition(&with_matrix(matrix), 256).await.is_err());
    }
    let mut bad_offset = PORTRAIT.to_vec();
    let offset = bad_offset.windows(4).position(|s| s == b"stco").unwrap() + 12;
    bad_offset[offset..offset + 4].copy_from_slice(&0u32.to_be_bytes());
    assert!(rendition(&bad_offset, 256).await.is_err());
}

#[tokio::test]
async fn iso_and_ffmpeg_share_one_worker_read_budget() {
    // The MOV takes seven reads (signature, four box headers, brand and moov).
    // Leave one request for the probe signature and none for its AVIO callback.
    let mut crowded = HEVC.to_vec();
    for _ in 0..(4096 - 7 - 1) {
        crowded.extend_from_slice(b"\0\0\0\x08free");
    }
    let metadata = run(&crowded, "--video-metadata-file-v1").await;
    assert_eq!(metadata.status.code(), Some(1));
    let error: serde_json::Value = serde_json::from_slice(&metadata.stdout).unwrap();
    assert_eq!(error["code"], "UNSUPPORTED");
    let preview = rendition(&crowded, 256).await.unwrap_err();
    assert_eq!(
        preview.code,
        stillharbour_core::domain::ErrorCode::Unsupported
    );
    assert!(preview.message.contains("limit"));
    assert_eq!(error["message"], preview.message);
}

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
