fn main() {
    if std::env::var_os("CARGO_FEATURE_FFMPEG_PROBE").is_some() {
        println!("cargo:rerun-if-env-changed=STILLHARBOUR_FFMPEG_SDK");
        println!("cargo:rerun-if-changed=native/ffmpeg_probe.c");
        println!("cargo:rerun-if-changed=native/ffmpeg_hdr.c");
        println!("cargo:rerun-if-changed=native/ffmpeg_playback.c");
        let sdk = std::path::PathBuf::from(
            std::env::var_os("STILLHARBOUR_FFMPEG_SDK")
                .expect("Use scripts/ffmpeg-probe.mjs with the pinned fixture SDK"),
        );
        assert!(sdk.is_absolute());
        cc::Build::new()
            .file("native/ffmpeg_probe.c")
            .file("native/ffmpeg_hdr.c")
            .file("native/ffmpeg_playback.c")
            .include(sdk.join("include"))
            .compile("stillharbour_ffmpeg_probe");
        println!(
            "cargo:rustc-link-search=native={}",
            sdk.join("lib").display()
        );
        for library in ["avformat", "avcodec", "avutil", "swscale", "avfilter"] {
            println!("cargo:rustc-link-lib=dylib={library}");
        }
    }
    println!("cargo:rerun-if-changed=native/imageio.c");
    println!("cargo:rerun-if-changed=native/backup_parent_guard.c");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("native/backup_parent_guard.c")
            .flag("-std=c11")
            .flag("-mmacosx-version-min=13.0")
            .warnings_into_errors(true)
            .compile("stillharbour_backup_parent_guard");
        cc::Build::new()
            .file("native/imageio.c")
            .flag("-std=c11")
            .flag("-mmacosx-version-min=13.0")
            .warnings_into_errors(true)
            .compile("stillharbour_imageio");
        for framework in ["ImageIO", "CoreGraphics", "CoreFoundation", "ColorSync"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
}
