fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/viewer_actions/vision.m");
        cc::Build::new()
            .file("src/viewer_actions/vision.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("viewer_vision");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=Foundation");
    }
    let commands: &'static [&'static str] =
        if std::env::var_os("CARGO_FEATURE_DESKTOP_TEST").is_some() {
            &[
                "foundation_request",
                "library_request",
                "test_library_fixture",
                "test_scroll_catalog",
                "test_performance",
                "test_generated_rename",
                "test_generated_rename_history",
                "test_generated_rename_worker",
            ]
        } else {
            &["foundation_request", "library_request"]
        };
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(commands)),
    )
    .expect("Tauri manifest must build");
}
