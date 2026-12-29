//! Real decoder and colour check, opt in on a Windows host with LibVLC 3.
#![cfg(windows)]

use std::{fs::File, path::Path, process::Command};
use stillharbour_core::{
    media::{MediaReport, PreviewFormat},
    rendition::read_frame,
};

fn poster(name: &str, edge: u32) -> MediaReport {
    let file = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../crates/core/tests/fixtures")
        .join(name);
    let before = std::fs::read(&file).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_stillharbour"))
        .env_clear()
        .args([
            "--media-worker-file-v2",
            &edge.to_string(),
            &(PreviewFormat::Video as u32).to_string(),
        ])
        .stdin(File::open(&file).unwrap())
        .output()
        .unwrap();
    assert!(output.status.success());
    assert_eq!(before, std::fs::read(&file).unwrap());
    read_frame(&output.stdout, edge).unwrap()
}

#[test]
#[ignore = "requires the installed 64-bit LibVLC 3 runtime"]
fn windows_hdr_posters_match_the_generated_colour_references() {
    // Use the same full-resolution colour patches as the independent
    // reference pipeline in crates/core/tests/ffmpeg_probe.rs.
    for (name, label, expected) in [
        (
            "generated-main10-smpte2084.mov",
            "PQ",
            [[52, 0, 0], [21, 40, 0], [54, 0, 13]],
        ),
        (
            "generated-main10-arib-std-b67.mov",
            "HLG",
            [[70, 1, 0], [39, 55, 0], [72, 0, 28]],
        ),
    ] {
        let report = poster(name, 256);
        assert!(report.color_policy.contains(label));
        let pixels = image::load_from_memory(&report.png).unwrap().into_rgba8();
        assert_eq!(pixels.dimensions(), (128, 96));
        for (x, rgb) in [10, 50, 90].into_iter().zip(expected) {
            let actual = pixels.get_pixel(x, 5);
            assert_eq!(actual[3], 255);
            for (i, value) in rgb.into_iter().enumerate() {
                assert!(actual[i].abs_diff(value) <= 3, "{label} {x}: {actual:?}");
            }
        }
        let small = poster(name, 32);
        let pixels = image::load_from_memory(&small.png).unwrap().into_rgba8();
        assert_eq!(pixels.dimensions(), (32, 24));
        assert!(pixels.pixels().all(|p| p[3] == 255));
        assert!(pixels.pixels().any(|p| p[0] > 120 && p[1] < 32));
    }
}

#[test]
#[ignore = "requires the installed 64-bit LibVLC 3 runtime"]
fn decoder_probe_uses_no_media_and_rejects_arguments() {
    for (args, success) in [(vec![], true), (vec!["extra"], false)] {
        let output = Command::new(env!("CARGO_BIN_EXE_stillharbour"))
            .env_clear()
            .arg("--check-video-decoder-v1")
            .args(args)
            .output()
            .unwrap();
        assert_eq!(output.status.success(), success);
        assert!(output.stdout.is_empty());
    }
}
