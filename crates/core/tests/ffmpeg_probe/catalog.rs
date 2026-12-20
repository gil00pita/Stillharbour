//! Exercise the normal Windows scanner, preview queue and persistent cache.
use super::{AV1, HEVC, HEVC_MKV, HLG, MAIN10, MKV, PORTRAIT, PQ, VP8, WEBM};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};
use stillharbour_core::{
    catalog::Catalog,
    library::{
        Library, LibraryOptions, THUMBNAIL_POLICY, VIDEO_PLAYBACK_POLICY, WorkerPaths, model::*,
    },
};

fn stage_worker(data: &Path) -> PathBuf {
    // The supervisor clears the environment. Keep the test DLLs alongside
    // the test executable, outside the scanned folder and desktop target.
    let bin = data.join("fixture-bin");
    fs::create_dir(&bin).unwrap();
    let sdk = Path::new(env!("STILLHARBOUR_FFMPEG_SDK")).join("bin");
    for name in [
        "avformat-62.dll",
        "avcodec-62.dll",
        "avfilter-11.dll",
        "avutil-60.dll",
        "swscale-9.dll",
        "swresample-6.dll",
    ] {
        fs::copy(sdk.join(name), bin.join(name)).unwrap();
    }
    let exe = bin.join("stillharbour-media-worker.exe");
    fs::copy(env!("CARGO_BIN_EXE_stillharbour-media-worker"), &exe).unwrap();
    exe
}

fn open(data: &Path, worker: &Path) -> Arc<Library> {
    Library::new(
        Arc::new(Catalog::open(data.join("Fixture.stillharbour")).unwrap()),
        LibraryOptions {
            data_directory: data.to_owned(),
            workers: WorkerPaths {
                executable: worker.to_owned(),
                exiftool: None,
                working_directory: data.join("work"),
            },
        },
    )
    .unwrap()
}

fn settle(library: &Arc<Library>) {
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let jobs = library.status().unwrap().jobs;
        if Arc::strong_count(library) == 1
            && jobs
                .iter()
                .all(|j| matches!(j.state.as_str(), "completed" | "partial"))
        {
            return;
        }
        assert!(Instant::now() < deadline, "Jobs did not settle: {jobs:?}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn settled_copy(library: &Arc<Library>) -> PlaybackStatus {
    let deadline = Instant::now() + Duration::from_secs(16);
    loop {
        let job = library.status().unwrap().playback_job.unwrap();
        if job.state != PlaybackStage::Preparing {
            return job;
        }
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn extended_scan_and_session_copy_require_fresh_authorization_for_every_seek() {
    use super::playback::CLIPS;
    use PlaybackStage::*;
    let data = tempfile::tempdir().unwrap();
    let source = tempfile::tempdir().unwrap();
    let worker = stage_worker(data.path());
    let library = open(data.path(), &worker);
    for clip in CLIPS {
        fs::write(source.path().join(clip.name), clip.bytes).unwrap();
    }
    fs::write(source.path().join("unsupported.mov"), PQ).unwrap();
    fs::write(source.path().join("opus.xmp"), b"sidecar").unwrap();
    let filter = ScanFilter {
        extensions: CLIPS
            .iter()
            .map(|c| c.name.split_once('.').unwrap().1.to_owned())
            .collect(),
        ..Default::default()
    };
    library
        .register(
            source.path().to_owned(),
            None,
            "Generated".into(),
            RootMode::Referenced,
            filter.clone(),
        )
        .unwrap();
    settle(&library);
    let page = library.query(AssetQuery::default(), None, 64).unwrap();
    let find = |name: &str| {
        page.assets
            .iter()
            .find(|a| a.name == name)
            .unwrap_or_else(|| panic!("missing {name}"))
    };
    for clip in CLIPS {
        let asset = find(clip.name);
        assert_eq!(
            asset.metadata_state, "ready",
            "{} {:?}",
            clip.name, asset.metadata_error
        );
        assert_eq!(
            asset.preview_state, "ready",
            "{} {:?}",
            clip.name, asset.preview_error
        );
        let detail = library.detail(asset.id.clone()).unwrap();
        assert_eq!(detail.root.filter, filter);
        assert_eq!(
            asset.detected_format.as_deref(),
            Some(clip.container.to_ascii_lowercase().as_str())
        );
        let png = library
            .cached_thumbnail(key(asset), THUMBNAIL_POLICY)
            .unwrap();
        assert_eq!(image::load_from_memory(&png).unwrap().width(), 64);
        assert_eq!(
            library
                .playback_status(&asset.id, &asset.revision)
                .unwrap()
                .state,
            CanPrepare,
            "{}",
            clip.name
        );
    }
    assert!(library.status().unwrap().playback_job.is_none());
    let item = find("opus.webm");
    let prepare = |asset: &AssetSummary| {
        library
            .prepare_playback(&asset.id, &asset.revision)
            .unwrap()
    };
    let first = prepare(item);
    assert_eq!(first.state, Preparing);
    assert!(library.cancel_playback("wrong").is_err());
    library
        .cancel_playback(first.job_id.as_deref().unwrap())
        .unwrap();
    assert_eq!(settled_copy(&library).state, Canceled);
    let second = prepare(item);
    assert_ne!(second.job_id, first.job_id);
    let ready = settled_copy(&library);
    assert_eq!(ready.state, Ready, "{}", ready.message);
    assert_eq!(prepare(item).job_id, ready.job_id);
    let policy = ready.policy.as_deref().unwrap();
    let read = |range, head| library.video_chunk(&item.id, &item.revision, policy, range, head);
    let head = read(None, true).unwrap();
    assert_eq!(head.mime, "video/mp4");
    assert!(head.bytes.is_empty());
    let mp4 = read(None, false).unwrap().bytes;
    assert_eq!(&mp4[4..8], b"ftyp");
    assert_eq!(
        read(Some("bytes=-16"), false).unwrap().bytes,
        mp4[mp4.len() - 16..]
    );
    assert!(read(Some("bytes=99999999-"), false).unwrap().span.is_none());
    assert!(
        library
            .video_chunk(&item.id, &"0".repeat(64), policy, None, false)
            .is_err()
    );
    assert!(
        library
            .video_chunk(
                &item.id,
                &item.revision,
                "compatibility-mp4-v0",
                None,
                false
            )
            .is_err()
    );
    for clip in CLIPS {
        assert_eq!(fs::read(source.path().join(clip.name)).unwrap(), clip.bytes);
    }
    assert_eq!(
        fs::read(source.path().join("opus.xmp")).unwrap(),
        b"sidecar"
    );
    let path = source.path().join("opus.webm");
    let away = source.path().join("away.webm");
    fs::rename(&path, &away).unwrap();
    assert!(read(None, false).is_err());
    assert_eq!(
        library
            .playback_status(&item.id, &item.revision)
            .unwrap()
            .state,
        Unavailable
    );
    fs::write(&path, WEBM).unwrap();
    assert!(read(None, false).is_err());
    assert_eq!(prepare(find("unsupported.mov")).state, Preparing);
    assert_eq!(settled_copy(&library).state, Failed);
    library.cancel_all();
    assert!(library.status().unwrap().playback_job.is_none());
}

fn key(item: &AssetSummary) -> ThumbnailKey {
    ThumbnailKey {
        asset_id: item.id.clone(),
        revision: item.revision.clone(),
        edge: 256,
    }
}

#[test]
fn explicit_filter_indexes_matroska_and_webm_by_content_without_granting_playback() {
    let data = tempfile::tempdir().unwrap();
    let source = tempfile::tempdir().unwrap();
    let worker = stage_worker(data.path());
    // Deliberately swap the first and fourth suffixes.
    let clips = [
        ("avc.WeBM", MKV, "MKV", "H.264"),
        ("hevc.MKV", HEVC_MKV, "MKV", "HEVC"),
        ("vp8.webm", VP8, "WebM", "VP8"),
        ("vp9.mKv", WEBM, "WebM", "VP9"),
        ("av1.WEBM", AV1, "WebM", "AV1"),
    ];
    for (name, bytes, _, _) in clips {
        fs::write(source.path().join(name), bytes).unwrap();
    }
    fs::write(source.path().join("incomplete.mkv"), &MKV[..24]).unwrap();
    fs::write(source.path().join("excluded.mov"), HEVC).unwrap();
    let library = open(data.path(), &worker);
    let filter = ScanFilter {
        extensions: vec!["mkv".into(), "webm".into()],
        ..Default::default()
    };
    let scan = library
        .register(
            source.path().to_owned(),
            None,
            "Generated Matroska and WebM".into(),
            RootMode::Referenced,
            filter.clone(),
        )
        .unwrap();
    settle(&library);
    let scan = library.job_details(scan.id).unwrap().job;
    assert_eq!((scan.indexed, scan.errors), (5, 1));
    let page = library.query(AssetQuery::default(), None, 64).unwrap();
    assert_eq!(page.assets.len(), clips.len() + 1);
    let bad = page
        .assets
        .iter()
        .find(|item| item.name == "incomplete.mkv")
        .unwrap();
    assert_eq!(bad.metadata_state, "unavailable");
    assert_eq!(bad.preview_state, "unavailable");
    assert!(
        library
            .cached_thumbnail(key(bad), THUMBNAIL_POLICY)
            .is_err()
    );
    let mut cached = Vec::new();
    for (name, bytes, container, codec) in clips {
        let item = page.assets.iter().find(|item| item.name == name).unwrap();
        assert_eq!(
            item.metadata_state, "ready",
            "{name}: {:?}",
            item.metadata_error
        );
        assert_eq!(
            item.preview_state, "ready",
            "{name}: {:?}",
            item.preview_error
        );
        let detail = library.detail(item.id.clone()).unwrap();
        assert_eq!(detail.root.filter, filter);
        let raw: serde_json::Value = serde_json::from_str(&detail.raw_metadata.unwrap()).unwrap();
        let tags = &raw[0];
        assert_eq!(tags["FileType"], container);
        assert_eq!(tags["VideoCodec"], codec);
        assert_eq!(
            tags["StillharbourMetadataPolicy"],
            "ffmpeg-video-fixture-v2"
        );
        assert_eq!(tags["Duration"], 1.0);
        assert_eq!(tags["VideoFrameRate"], 2.0);
        assert_eq!(
            item.detected_format.as_deref(),
            Some(container.to_ascii_lowercase().as_str())
        );
        assert!(
            library
                .video_chunk(
                    &item.id,
                    &item.revision,
                    VIDEO_PLAYBACK_POLICY,
                    Some("bytes=0-7"),
                    false
                )
                .is_err()
        );
        let png = library
            .cached_thumbnail(key(item), THUMBNAIL_POLICY)
            .unwrap();
        let image = image::load_from_memory(&png).unwrap().into_rgb8();
        assert_eq!(
            image.dimensions(),
            if codec == "VP9" { (256, 192) } else { (64, 48) }
        );
        assert!(image.pixels().any(|p| p[0] > 150 && p[1] < 100));
        cached.push((key(item), png));
        assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
    }
    drop(library);
    let library = open(data.path(), &worker);
    for (key, png) in cached {
        assert_eq!(
            library.cached_thumbnail(key, THUMBNAIL_POLICY).unwrap(),
            png
        );
    }
    assert_eq!(
        fs::read(source.path().join("incomplete.mkv")).unwrap(),
        &MKV[..24]
    );
    assert_eq!(fs::read(source.path().join("excluded.mov")).unwrap(), HEVC);
}

#[test]
fn scan_caches_oriented_hevc_posters_and_keeps_failures_separate_from_metadata() {
    let data = tempfile::tempdir().unwrap();
    let source = tempfile::tempdir().unwrap();
    let worker = stage_worker(data.path());
    let mut damaged = HEVC.to_vec();
    let start = damaged.windows(4).position(|b| b == b"mdat").unwrap() + 4;
    let end = damaged.windows(4).position(|b| b == b"moov").unwrap() - 4;
    damaged[start..end].fill(0);
    let clips = [
        ("landscape.MoV", HEVC),
        ("portrait.MP4", PORTRAIT),
        ("main10.mov", MAIN10),
        ("pq.mov", PQ),
        ("hlg.mov", HLG),
        ("damaged.mov", &damaged),
        (
            "ordinary.mp4",
            include_bytes!("../fixtures/generated-avc.mp4"),
        ),
    ];
    for (name, bytes) in clips {
        fs::write(source.path().join(name), bytes).unwrap();
    }
    let library = open(data.path(), &worker);
    let job = library
        .register(
            source.path().to_owned(),
            None,
            "Generated videos".into(),
            RootMode::Referenced,
            ScanFilter {
                extensions: DEFAULT_PHOTO_EXTENSIONS
                    .iter()
                    .map(|s| s.to_string())
                    .collect(),
                ..Default::default()
            },
        )
        .unwrap();
    settle(&library);
    let scan = library.job_details(job.id).unwrap().job;
    assert_eq!((scan.indexed, scan.errors), (7, 0));
    let previews = library
        .status()
        .unwrap()
        .jobs
        .into_iter()
        .find(|job| matches!(job.kind, Some(JobKind::Thumbnails)))
        .unwrap();
    assert_eq!((previews.indexed, previews.errors), (6, 1));
    let page = library.query(AssetQuery::default(), None, 64).unwrap();
    assert_eq!(page.assets.len(), clips.len());
    let mut ready = Vec::new();
    for (name, bytes) in clips {
        let item = page.assets.iter().find(|item| item.name == name).unwrap();
        assert_eq!(item.metadata_state, "ready", "{:?}", item.metadata_error);
        let detail = library.detail(item.id.clone()).unwrap();
        let raw: serde_json::Value = serde_json::from_str(&detail.raw_metadata.unwrap()).unwrap();
        let tags = &raw[0];
        let ordinary = name == "ordinary.mp4";
        let portrait = name == "portrait.MP4";
        assert_eq!(
            tags["FileType"],
            if portrait || ordinary { "MP4" } else { "MOV" }
        );
        assert_eq!(tags["VideoCodec"], if ordinary { "H.264" } else { "HEVC" });
        assert_eq!(
            tags["StillharbourMetadataPolicy"],
            if ordinary {
                "video-v2"
            } else {
                "ffmpeg-video-fixture-v2"
            }
        );
        assert_eq!(tags["Duration"], 1.0);
        assert_eq!(tags["VideoFrameRate"], 2.0);
        assert_eq!(tags["Orientation"], if portrait { 8 } else { 1 });
        if portrait {
            assert_eq!(tags["CreateDate"], "2020:02:29 12:34:56Z");
            assert_eq!((item.width, item.height), (Some(480), Some(640)));
        }
        let chunk = library.video_chunk(
            &item.id,
            &item.revision,
            VIDEO_PLAYBACK_POLICY,
            Some("bytes=4-11"),
            false,
        );
        assert_eq!(chunk.is_ok(), ordinary);
        let png = library.cached_thumbnail(key(item), THUMBNAIL_POLICY);
        if name == "damaged.mov" {
            assert_eq!(item.preview_state, "unavailable");
            assert!(item.preview_error.is_some());
            assert!(png.is_err());
        } else {
            assert_eq!(item.preview_state, "ready", "{:?}", item.preview_error);
            let png = png.unwrap();
            let image = image::load_from_memory(&png).unwrap();
            assert_eq!(
                (image.width(), image.height()),
                match name {
                    "portrait.MP4" => (192, 256),
                    "main10.mov" | "pq.mov" | "hlg.mov" => (128, 96),
                    _ => (64, 48),
                }
            );
            ready.push((key(item), png));
        }
        assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
    }
    drop(library);
    let library = open(data.path(), &worker);
    for (key, png) in ready {
        assert_eq!(
            library
                .cached_thumbnail(key.clone(), THUMBNAIL_POLICY)
                .unwrap(),
            png
        );
        let lookup = library
            .cached_thumbnails(vec![ThumbnailKey { edge: 1024, ..key }], "1".into())
            .unwrap();
        assert_eq!(lookup[0].fallback_edge, Some(256));
    }
    let warm = library.generate_thumbnails(job.root_id.clone()).unwrap();
    settle(&library);
    let reused = library.job_details(warm.id).unwrap().job;
    assert_eq!((reused.indexed, reused.skipped, reused.errors), (0, 6, 1));
    for (name, bytes) in clips {
        assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
    }

    // Simulate an external replacement in this disposable directory only.
    // An old gallery key must not satisfy the new revision or its fallback.
    let old = page
        .assets
        .iter()
        .find(|item| item.name == "portrait.MP4")
        .unwrap();
    let path = source.path().join(&old.name);
    fs::write(&path, HEVC).unwrap();
    library
        .scan(job.root_id.clone(), ScanFilter::default())
        .unwrap();
    settle(&library);
    let updated = library.detail(old.id.clone()).unwrap().asset;
    assert_ne!(updated.revision, old.revision);
    assert_eq!((updated.width, updated.height), (Some(64), Some(48)));
    let stale = library
        .cached_thumbnails(vec![key(old)], "2".into())
        .unwrap();
    assert_eq!(stale[0].state, "unavailable");
    assert_eq!(stale[0].fallback_edge, None);
    library.generate_thumbnails(job.root_id).unwrap();
    settle(&library);
    let png = library
        .cached_thumbnail(key(&updated), THUMBNAIL_POLICY)
        .unwrap();
    let image = image::load_from_memory(&png).unwrap();
    assert_eq!((image.width(), image.height()), (64, 48));
    assert_eq!(fs::read(path).unwrap(), HEVC);
}
