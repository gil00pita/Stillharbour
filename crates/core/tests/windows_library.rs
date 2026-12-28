#![cfg(windows)]
use std::{
    fs,
    path::Path,
    sync::Arc,
    time::{Duration, Instant},
};
use stillharbour_core::{
    catalog::Catalog,
    domain::ErrorCode,
    filesystem,
    library::{Library, LibraryOptions, THUMBNAIL_POLICY, WorkerPaths, model::*},
};

#[path = "common/library_overlap.rs"]
mod library_overlap;

fn wait(library: &Arc<Library>, job: &str) {
    wait_for_scan(library, job, Duration::from_secs(30));
}

fn wait_for_scan(library: &Arc<Library>, job: &str, timeout: Duration) {
    let deadline = Instant::now() + timeout;
    loop {
        let status = library.status().unwrap();
        if let Some(item) = status.jobs.iter().find(|j| j.id == job)
            && !matches!(
                item.state.as_str(),
                "queued" | "running" | "cancel_requested"
            )
        {
            assert!(
                matches!(item.state.as_str(), "completed" | "partial"),
                "{}: {}",
                item.state,
                item.message
            );
            return;
        }
        assert!(
            Instant::now() < deadline,
            "Windows fixture scan did not settle"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

fn open(data: &Path) -> (Arc<Catalog>, Arc<Library>) {
    let catalog = Arc::new(Catalog::open(data.join("Fixture.stillharbour")).unwrap());
    let library = Library::new(
        catalog.clone(),
        LibraryOptions {
            data_directory: data.to_owned(),
            workers: WorkerPaths {
                executable: env!("CARGO_BIN_EXE_stillharbour-media-worker").into(),
                exiftool: None,
                working_directory: data.join("worker"),
            },
        },
    )
    .unwrap();
    (catalog, library)
}

fn settle(library: &Arc<Library>) {
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let status = library.status().unwrap();
        if status
            .jobs
            .iter()
            .all(|j| !matches!(j.state.as_str(), "queued" | "running" | "cancel_requested"))
            && Arc::strong_count(library) == 1
        {
            return;
        }
        assert!(
            Instant::now() < deadline,
            "Owned Windows scan/preview workers did not settle"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[cfg(feature = "fixture-probes")]
#[test]
#[ignore = "manual timing of a first scan, with preview work held"]
fn generated_indexing_without_previews() {
    const COUNT: u32 = 8;
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let mut jpeg = Vec::new();
    let photo = image::RgbImage::from_fn(4000, 3000, |x, y| {
        image::Rgb([x as u8, y as u8, (x ^ y) as u8])
    });
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 90)
        .encode_image(&photo)
        .unwrap();
    drop(photo);
    let path = |i| source.path().join(format!("generated-{i}.jpg"));
    for i in 0..COUNT {
        fs::write(path(i), &jpeg).unwrap();
    }
    let (_catalog, library) = open(data.path());
    library.hold_initial_previews_for_probe(true);
    let root = filesystem::open_directory_readonly(source.path()).unwrap();
    let identity = filesystem::identity(&root).unwrap();
    drop(root);
    let start = Instant::now();
    let job = library
        .register(
            source.path().to_owned(),
            Some(identity),
            "Generated indexing probe".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait_for_scan(&library, &job.id, Duration::from_secs(120));
    let elapsed = start.elapsed();
    let scan = library.job_details(job.id.clone()).unwrap().job;
    assert_eq!((scan.indexed, scan.errors), (COUNT, 0));
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(page.assets.len(), COUNT as usize);
    assert!(page.assets.iter().all(|asset| {
        asset.metadata_state == "ready"
            && asset.preview_state == "pending"
            && asset.width == Some(4000)
            && asset.height == Some(3000)
    }));
    assert_eq!(
        fs::read_dir(data.path().join("thumbnails"))
            .unwrap()
            .count(),
        0
    );
    let preview_start = Instant::now();
    library.hold_initial_previews_for_probe(false);
    settle(&library);
    let preview_elapsed = preview_start.elapsed();
    let previews = library
        .job_details(format!("thumbnail:initial:{}", job.root_id))
        .unwrap()
        .job;
    assert_eq!((previews.indexed, previews.errors), (COUNT, 0));
    let warm_start = Instant::now();
    let warm = library.generate_thumbnails(job.root_id).unwrap();
    settle(&library);
    let warm_elapsed = warm_start.elapsed();
    let reused = library.job_details(warm.id).unwrap().job;
    assert_eq!(
        (reused.indexed, reused.skipped, reused.errors),
        (0, COUNT, 0)
    );
    for i in 0..COUNT {
        assert!(fs::read(path(i)).unwrap() == jpeg);
    }
    eprintln!(
        "First scan: {COUNT} 12 MP JPEGs ({} bytes each), {elapsed:.3?} total, {:.3?} per file",
        jpeg.len(),
        elapsed / COUNT
    );
    eprintln!("256 px previews: {preview_elapsed:.3?} cold, {warm_elapsed:.3?} cached");
}

#[test]
#[ignore = "manual timing of a reopened gallery with generated thumbnails"]
fn generated_gallery_cache_reads() {
    const COUNT: usize = 32;
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let mut jpeg = Vec::new();
    let photo = image::RgbImage::from_fn(400, 300, |x, y| {
        image::Rgb([x as u8, y as u8, (x ^ y) as u8])
    });
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 90)
        .encode_image(&photo)
        .unwrap();
    let path = |i| source.path().join(format!("generated-{i}.jpg"));
    for i in 0..COUNT {
        fs::write(path(i), &jpeg).unwrap();
    }
    {
        let (_catalog, library) = open(data.path());
        let job = library
            .register(
                source.path().to_owned(),
                None,
                "Generated gallery".into(),
                RootMode::Referenced,
                ScanFilter::default(),
            )
            .unwrap();
        wait(&library, &job.id);
        settle(&library);
    }
    let (_catalog, library) = open(data.path());
    let page = library.query(AssetQuery::default(), None, 64).unwrap();
    let keys: Vec<_> = page
        .assets
        .into_iter()
        .map(|asset| ThumbnailKey {
            asset_id: asset.id,
            revision: asset.revision,
            edge: 256,
        })
        .collect();
    assert_eq!(keys.len(), COUNT);
    let mut times = Vec::new();
    for generation in 1..=11 {
        let start = Instant::now();
        let results = library
            .cached_thumbnails(keys.clone(), generation.to_string())
            .unwrap();
        let batch = start.elapsed();
        assert_eq!(results.len(), COUNT);
        assert!(results.iter().all(|result| result.state == "ready"));
        for key in &keys {
            library
                .cached_thumbnail(key.clone(), THUMBNAIL_POLICY)
                .unwrap();
        }
        let elapsed = start.elapsed();
        times.push((elapsed, batch, elapsed - batch));
    }
    times.sort_unstable();
    let (total, batch, reads) = times[times.len() / 2];
    eprintln!(
        "Median of 11 passes, {COUNT} cached tiles: {total:.3?} ({batch:.3?} lookup, {reads:.3?} serial reads)"
    );
    for i in 0..COUNT {
        assert_eq!(fs::read(path(i)).unwrap(), jpeg);
    }
}

#[test]
fn first_pass_publishes_gallery_thumbnails_and_larger_requests_reuse_them() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let path = source.path().join("generated.jpg");
    image::RgbImage::from_pixel(800, 600, image::Rgb([70, 160, 100]))
        .save(&path)
        .unwrap();
    let before = fs::read(&path).unwrap();
    let (catalog, library) = open(data.path());
    let job = library
        .register(
            source.path().to_owned(),
            None,
            "Generated".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &job.id);
    settle(&library);
    let asset = library
        .query(AssetQuery::default(), None, 64)
        .unwrap()
        .assets
        .remove(0);
    let key = ThumbnailKey {
        asset_id: asset.id,
        revision: asset.revision,
        edge: 256,
    };
    let bytes = library
        .cached_thumbnail(key.clone(), THUMBNAIL_POLICY)
        .unwrap();
    let image = image::load_from_memory(&bytes).unwrap();
    assert_eq!((image.width(), image.height()), (256, 192));
    let large = ThumbnailKey {
        edge: 1024,
        ..key.clone()
    };
    let lookup = library
        .cached_thumbnails(vec![large; 64], "1".into())
        .unwrap();
    assert!(
        lookup
            .iter()
            .all(|r| r.state == "pending" && r.fallback_edge == Some(256))
    );
    let warm = library.generate_thumbnails(job.root_id).unwrap();
    settle(&library);
    let reused = library.job_details(warm.id).unwrap().job;
    assert_eq!((reused.indexed, reused.skipped, reused.errors), (0, 1, 0));
    assert_eq!(
        fs::read_dir(data.path().join("thumbnails"))
            .unwrap()
            .count(),
        1
    );

    // A new session can browse the existing scan and preview without another job.
    let jobs = library.status().unwrap().jobs.len();
    drop(library);
    drop(catalog);
    let (_catalog, reopened) = open(data.path());
    let page = reopened.query(AssetQuery::default(), None, 64).unwrap();
    assert_eq!(page.assets[0].id, key.asset_id);
    assert_eq!(
        reopened.cached_thumbnail(key, THUMBNAIL_POLICY).unwrap(),
        bytes
    );
    assert_eq!(reopened.status().unwrap().jobs.len(), jobs);
    assert_eq!(fs::read(path).unwrap(), before);
}

#[test]
fn maintenance_retains_a_locked_library_then_clears_previews_and_forgets_only_the_catalog_root() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let photo = source.path().join("one.png");
    image::RgbImage::from_pixel(64, 32, image::Rgb([30, 80, 120]))
        .save(&photo)
        .unwrap();
    let original = fs::read(&photo).unwrap();
    let sidecar = source.path().join("one.xmp");
    fs::write(&sidecar, b"generated sidecar").unwrap();
    let (_catalog, library) = open(data.path());
    let root = filesystem::open_directory_readonly(source.path()).unwrap();
    let job = library
        .register(
            source.path().to_owned(),
            Some(filesystem::identity(&root).unwrap()),
            "Generated cleanup".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &job.id);
    settle(&library);
    let target = MaintenanceTarget::Library {
        root_id: job.root_id.clone(),
    };
    let review = library.prepare_maintenance(target.clone()).unwrap();
    assert_eq!(review.cached_previews, 1);
    let cache = data.path().join("thumbnails");
    let preview = fs::read_dir(&cache)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .find(|path| path.extension().is_some_and(|ext| ext == "png"))
        .unwrap();
    let neighbor = cache.join(format!("{}.png", "f".repeat(64)));
    fs::write(&neighbor, &original).unwrap();
    let lock = fs::File::open(&preview).unwrap();
    assert!(library.apply_maintenance(review.id.clone()).is_err());
    assert!(preview.exists());
    assert!(library.root_exists(job.root_id.clone()).unwrap());
    drop(lock);
    assert_eq!(
        library.apply_maintenance(review.id).unwrap_err().code,
        ErrorCode::InvalidInput
    );

    let clear = library
        .prepare_maintenance(MaintenanceTarget::PreviewCache)
        .unwrap();
    assert_eq!(clear.cached_previews, 1);
    assert_eq!(
        library.apply_maintenance(clear.id).unwrap().cleared_entries,
        1
    );
    assert!(!preview.exists());
    assert!(library.root_exists(job.root_id.clone()).unwrap());
    let removal = library.prepare_maintenance(target).unwrap();
    assert_eq!(removal.cached_previews, 0);
    let done = library.apply_maintenance(removal.id).unwrap();
    assert_eq!(done.removed_root_id.as_ref(), Some(&job.root_id));
    assert!(!library.root_exists(job.root_id).unwrap());
    assert_eq!(fs::read(&neighbor).unwrap(), original);
    assert_eq!(fs::read(&photo).unwrap(), original);
    assert_eq!(fs::read(&sidecar).unwrap(), b"generated sidecar");
}

#[test]
fn reopened_ntfs_monitor_indexes_only_changed_photos_and_their_previews() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let write = |name: &str, color: u8| {
        image::RgbImage::from_pixel(48, 32, image::Rgb([color, 80, 120]))
            .save(source.path().join(name))
            .unwrap();
    };
    write("keep.png", 10);
    write("edit.png", 20);
    let original = fs::read(source.path().join("keep.png")).unwrap();
    let initial = {
        let (_catalog, library) = open(data.path());
        let job = library
            .register(
                source.path().to_owned(),
                None,
                "Photo monitor".into(),
                RootMode::Referenced,
                ScanFilter::default(),
            )
            .unwrap();
        wait(&library, &job.id);
        settle(&library);
        job.id
    };
    write("edit.png", 30);
    write("added.png", 40);
    let (_catalog, library) = open(data.path());
    library.start_monitoring().unwrap();
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let status = library.status().unwrap();
        let scan = status
            .jobs
            .iter()
            .find(|j| j.id != initial && !j.id.starts_with("thumbnail:") && j.state == "completed");
        let thumbnails = status.jobs.iter().find(|j| {
            j.id.starts_with("thumbnail:")
                && !j.id.starts_with("thumbnail:initial:")
                && j.state == "completed"
        });
        if let (Some(scan), Some(thumbnails)) = (scan, thumbnails) {
            assert_eq!(scan.processed_files, Some(2));
            assert_eq!(scan.indexed, 2);
            assert_eq!(thumbnails.indexed, 2);
            assert_eq!(thumbnails.skipped, 0);
            break;
        }
        assert!(
            Instant::now() < deadline,
            "Monitor failed to settle: {:?}",
            status.jobs
        );
        std::thread::sleep(Duration::from_millis(50));
    }
    assert_eq!(
        library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .total,
        3
    );
    assert_eq!(fs::read(source.path().join("keep.png")).unwrap(), original);
    library.cancel_all();
    settle(&library);
}

#[test]
fn local_ntfs_scan_indexes_filters_reconciles_and_preserves_generated_sources() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    fs::create_dir(source.path().join("nested")).unwrap();
    for path in ["one.png", "nested/two.JPG", "nested/three.webp"] {
        image::RgbImage::from_pixel(64, 32, image::Rgb([30, 80, 120]))
            .save(source.path().join(path))
            .unwrap();
    }
    fs::write(source.path().join("one.xmp"), b"unique sidecar").unwrap();
    let originals: Vec<_> = ["one.png", "nested/two.JPG", "nested/three.webp", "one.xmp"]
        .into_iter()
        .map(|p| (p, fs::read(source.path().join(p)).unwrap()))
        .collect();
    let (catalog, library) = open(data.path());
    #[cfg(feature = "fixture-probes")]
    library.hold_initial_previews_for_probe(true);
    let handle = filesystem::open_directory_readonly(source.path()).unwrap();
    let identity = filesystem::identity(&handle).unwrap();
    drop(handle);
    assert_eq!(
        library
            .register_verified(
                source.path().to_owned(),
                (identity.clone(), "wrong-volume".into()),
                "replaced volume".into(),
                RootMode::Referenced,
                ScanFilter::default()
            )
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    assert!(library.status().unwrap().roots.is_empty());
    let job = library
        .register(
            source.path().to_owned(),
            Some(identity.clone()),
            "Windows fixture".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &job.id);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(
        page.total,
        3,
        "{:?}",
        library.job_details(job.id.clone()).unwrap()
    );
    assert!(
        page.assets
            .iter()
            .all(|a| a.metadata_state == "ready" && a.width == Some(64) && a.height == Some(32))
    );
    assert!(page.assets.iter().all(|a| matches!(
        a.date_source.as_str(),
        "filesystem_modified" | "filesystem_created"
    )));
    let root_id = page.assets[0].root_id.clone();
    let removal = library
        .prepare_maintenance(MaintenanceTarget::Library {
            root_id: root_id.clone(),
        })
        .unwrap();
    assert_eq!(removal.asset_count, 4);
    assert!(library.root_exists(root_id.clone()).unwrap());
    assert!(library.status().unwrap().jobs.iter().all(|job| !matches!(
        job.state.as_str(),
        "queued" | "running" | "cancel_requested"
    )));
    #[cfg(feature = "fixture-probes")]
    library.hold_initial_previews_for_probe(false);
    library.generate_thumbnails(root_id.clone()).unwrap();
    // Destination preflight is read-only and bound to this exact preview.
    settle(&library);
    let template = stillharbour_core::organization::OrganizationTemplate {
        pattern: "{original_stem}.{ext}".into(),
        event: String::new(),
        missing_date: stillharbour_core::organization::MissingDatePolicy::Undated,
        filename_stem_case: None,
    };
    let ids = page
        .assets
        .iter()
        .map(|asset| asset.id.clone())
        .collect::<Vec<_>>();
    let preview = library
        .organization_preview(ids.clone(), template.clone())
        .unwrap();
    let destination = tempfile::tempdir().unwrap();
    fs::write(
        destination.path().join("destination-only.txt"),
        b"retain destination",
    )
    .unwrap();
    let check = |path: &Path, fingerprint: String, volume_override: Option<&str>| {
        let handle = filesystem::open_directory_readonly(path).unwrap();
        let expected = (
            filesystem::identity(&handle).unwrap(),
            volume_override.map(str::to_owned).unwrap_or_else(|| {
                stillharbour_core::library::native::volume_token(&handle).unwrap()
            }),
        );
        drop(handle);
        library.organization_destination(
            ids.clone(),
            template.clone(),
            fingerprint,
            path.to_owned(),
            expected,
        )
    };
    let review = check(destination.path(), preview.fingerprint.clone(), None).unwrap();
    assert!(!review.execution_available && !review.persisted);
    assert_eq!(review.preview_fingerprint, preview.fingerprint);
    assert_eq!(
        review.fingerprint,
        check(destination.path(), preview.fingerprint.clone(), None)
            .unwrap()
            .fingerprint
    );
    for path in [
        source.path(),
        &source.path().join("nested"),
        data.path(),
        destination.path().parent().unwrap(),
    ] {
        assert!(check(path, preview.fingerprint.clone(), None).is_err());
    }
    assert_eq!(
        check(destination.path(), "stale".into(), None)
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    assert_eq!(
        check(
            destination.path(),
            preview.fingerprint.clone(),
            Some("wrong-volume")
        )
        .unwrap_err()
        .code,
        ErrorCode::Conflict
    );
    assert_eq!(
        fs::read(destination.path().join("destination-only.txt")).unwrap(),
        b"retain destination"
    );
    assert_eq!(fs::read_dir(destination.path()).unwrap().count(), 1);
    // Saved versions and drafts change only the catalog, survive reopening and
    // retain the old template even when a new version is saved.
    use stillharbour_core::operations::{
        PlanDraftInput, PlanExportFormat, PlanState, TemplateSave,
    };
    let saved = library
        .organization_template_save(TemplateSave {
            samples: vec![stillharbour_core::organization::TemplateSample {
                relative_path: "Family/Photo.JPG".into(),
                capture: None,
                metadata: None,
                sequence: 1,
                expected_target: "Photo.JPG".into(),
            }],
            previous: None,
            name: "Fixture template".into(),
            description: "Generated sources".into(),
            template: template.clone(),
        })
        .unwrap();
    let handle = filesystem::open_directory_readonly(destination.path()).unwrap();
    let expected = (
        filesystem::identity(&handle).unwrap(),
        stillharbour_core::library::native::volume_token(&handle).unwrap(),
    );
    drop(handle);
    let draft = library
        .organization_plan_create(
            PlanDraftInput {
                destination_root_id: None,
                asset_ids: ids.clone(),
                template: template.clone(),
                preview_fingerprint: preview.fingerprint.clone(),
                template_reference: Some(saved.reference.clone()),
            },
            destination.path().to_owned(),
            expected,
        )
        .unwrap();
    assert_eq!(draft.plan.state, PlanState::Draft);
    assert!(!draft.plan.execution_available && !draft.stale);
    assert_eq!(draft.plan.blockers.len(), 4);
    let companion_source = draft
        .plan
        .preview
        .rows
        .iter()
        .find(|row| row.source_path.ends_with("one.png"))
        .unwrap();
    let companion_inventory = library
        .organization_bundle_inventory(
            companion_source.asset_id.clone(),
            companion_source.source_revision.clone(),
        )
        .unwrap();
    assert!(companion_inventory.inventory_complete);
    assert!(
        companion_inventory
            .entries
            .iter()
            .any(|entry| entry.name == "one.xmp")
    );
    let companion_decision = library
        .organization_bundle_confirm(stillharbour_core::operations::BundleConfirmationInput {
            plan_id: draft.plan.id.clone(),
            asset_id: companion_source.asset_id.clone(),
            source_revision: companion_source.source_revision.clone(),
            inventory_fingerprint: companion_inventory.fingerprint,
            companion_ids: companion_inventory
                .entries
                .iter()
                .filter(|entry| {
                    entry.selectable
                        && entry.relation
                            != stillharbour_core::operations::BundleRelation::Additional
                })
                .map(|entry| entry.id.clone())
                .collect(),
            reviewed_all_entries: true,
        })
        .unwrap();
    assert_eq!(companion_decision.files.len(), 2);
    let next = library
        .organization_template_save(TemplateSave {
            samples: vec![stillharbour_core::organization::TemplateSample {
                relative_path: "Family/Photo.JPG".into(),
                capture: None,
                metadata: None,
                sequence: 1,
                expected_target: "new/Photo.JPG".into(),
            }],
            previous: Some(saved.reference.clone()),
            name: "Fixture template".into(),
            description: "New version".into(),
            template: stillharbour_core::organization::OrganizationTemplate {
                pattern: "new/{original_stem}.{ext}".into(),
                ..template.clone()
            },
        })
        .unwrap();
    assert_eq!(next.reference.version, 2);
    assert_eq!(library.organization_templates().unwrap().len(), 1);
    assert_eq!(
        library
            .organization_plan(draft.plan.id.clone())
            .unwrap()
            .plan
            .template_reference
            .unwrap()
            .version,
        1
    );
    let json = library
        .organization_plan_export(draft.plan.id.clone(), PlanExportFormat::Json)
        .unwrap();
    assert!(!json.text.contains("destination_native"));
    let export_folder = tempfile::tempdir().unwrap();
    std::fs::write(
        export_folder.path().join("destination-only"),
        b"retain export neighbor",
    )
    .unwrap();
    let export_handle = filesystem::open_directory_readonly(export_folder.path()).unwrap();
    let export_expected = (
        filesystem::identity(&export_handle).unwrap(),
        stillharbour_core::library::native::volume_token(&export_handle).unwrap(),
    );
    drop(export_handle);
    let exported = library
        .organization_plan_save_export(
            draft.plan.id.clone(),
            PlanExportFormat::Json,
            export_folder.path().to_owned(),
            export_expected.clone(),
        )
        .unwrap();
    assert_eq!(std::fs::read(&exported.path).unwrap(), json.text.as_bytes());
    assert_eq!(
        exported.digest,
        blake3::hash(json.text.as_bytes()).to_hex().to_string()
    );
    assert_eq!(
        library
            .organization_plan_save_export(
                draft.plan.id.clone(),
                PlanExportFormat::Json,
                export_folder.path().to_owned(),
                export_expected
            )
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    assert_eq!(std::fs::read(&exported.path).unwrap(), json.text.as_bytes());
    assert_eq!(
        std::fs::read(export_folder.path().join("destination-only")).unwrap(),
        b"retain export neighbor"
    );
    let forbidden_handle = filesystem::open_directory_readonly(source.path()).unwrap();
    let forbidden_expected = (
        filesystem::identity(&forbidden_handle).unwrap(),
        stillharbour_core::library::native::volume_token(&forbidden_handle).unwrap(),
    );
    drop(forbidden_handle);
    assert!(
        library
            .organization_plan_save_export(
                draft.plan.id.clone(),
                PlanExportFormat::Json,
                source.path().to_owned(),
                forbidden_expected
            )
            .is_err()
    );
    let csv = library
        .organization_plan_export(draft.plan.id.clone(), PlanExportFormat::Csv)
        .unwrap();
    assert_eq!(csv.text.lines().count(), 4);
    library
        .annotate(
            AssetSelection::Ids {
                ids: vec![ids[0].clone()],
            },
            AnnotationPatch {
                favorite: Some(true),
                rating: None,
                tags: None,
            },
        )
        .unwrap();
    assert!(
        library
            .organization_plan(draft.plan.id.clone())
            .unwrap()
            .stale
    );
    let frozen_digest = draft.plan.digest.clone();
    settle(&library);
    drop(library);
    drop(catalog);
    let (catalog, library) = open(data.path());
    let reopened = library.organization_plan(draft.plan.id.clone()).unwrap();
    let reopened_companions = library
        .organization_bundle_reviews(draft.plan.id.clone(), companion_decision.asset_id.clone())
        .unwrap();
    assert_eq!(
        reopened_companions[0].fingerprint,
        companion_decision.fingerprint
    );
    let retained_templates = library.organization_templates().unwrap();
    assert_eq!(retained_templates[0].reference.version, 2);
    assert_eq!(
        retained_templates[0].policies.sample_outputs,
        ["new/Photo.JPG"]
    );
    assert_eq!(saved.policies.sample_outputs, ["Photo.JPG"]);
    assert!(reopened.stale);
    assert_eq!(reopened.plan.digest, frozen_digest);
    assert_eq!(
        library.organization_plans(None).unwrap().plans[0].id,
        draft.plan.id
    );
    assert!(
        library
            .register(
                source.path().join("nested"),
                None,
                "overlap".into(),
                RootMode::Referenced,
                ScanFilter::default()
            )
            .is_err()
    );
    let wrong = tempfile::tempdir().unwrap();
    assert_eq!(
        library
            .register(
                wrong.path().to_owned(),
                Some(identity),
                "changed".into(),
                RootMode::Referenced,
                ScanFilter::default()
            )
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    let filter = ScanFilter {
        excluded_folders: vec!["nested".into()],
        ..Default::default()
    };
    let scan = library.scan(root_id.clone(), filter).unwrap();
    wait(&library, &scan.id);
    settle(&library);
    assert_eq!(
        library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .total,
        1
    );
    let scan = library.scan(root_id, ScanFilter::default()).unwrap();
    wait(&library, &scan.id);
    assert_eq!(
        library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .total,
        3
    );
    for (path, bytes) in originals {
        assert_eq!(fs::read(source.path().join(path)).unwrap(), bytes);
    }
    settle(&library);
    library.cancel_all();
    drop(library);
    drop(catalog);
}

#[test]
fn indexing_reads_headers_and_leaves_pixel_failures_to_the_preview_job() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let path = source.path().join("damaged-pixels.png");
    image::RgbImage::from_pixel(64, 32, image::Rgb([12, 34, 56]))
        .save(&path)
        .unwrap();
    let mut bytes = fs::read(&path).unwrap();
    // Keep the container and dimensions intact, but break the zlib stream.
    let idat = bytes.windows(4).position(|part| part == b"IDAT").unwrap();
    bytes[idat + 4] = 0;
    fs::write(&path, &bytes).unwrap();
    let (_catalog, library) = open(data.path());
    let scan = library
        .register(
            source.path().to_owned(),
            None,
            "Generated damaged pixels".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &scan.id);
    settle(&library);
    let result = library.job_details(scan.id).unwrap().job;
    assert_eq!((result.indexed, result.errors), (1, 0));
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    let asset = &page.assets[0];
    assert_eq!((asset.width, asset.height), (Some(64), Some(32)));
    assert_eq!(asset.metadata_state, "ready");
    assert_eq!(asset.preview_state, "unavailable");
    assert!(asset.preview_error.is_some());
    assert_eq!(fs::read(&path).unwrap(), bytes);
}

#[test]
fn media_failures_keep_specific_reasons_in_scan_details_and_on_retry() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let files: [(&str, &[u8], &str); 4] = [
        ("empty.png", b"", "0 bytes"),
        ("broken.jpg", b"private-test-data", "file header"),
        ("truncated.png", b"\x89PNG\r\n\x1a\n", "image data"),
        ("photo.heic", b"\x00\x00\x00\x18ftypheic", "HEIF or HEIC"),
    ];
    for (name, bytes, _) in files {
        fs::write(source.path().join(name), bytes).unwrap();
    }
    let (_catalog, library) = open(data.path());
    let job = library
        .register(
            source.path().to_owned(),
            None,
            "Generated issue examples".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    let check = |id: &str| {
        wait(&library, id);
        let entries = library.job_details(id.into()).unwrap().entries;
        for (name, bytes, reason) in files {
            let entry = entries.iter().find(|entry| entry.path == name).unwrap();
            assert_eq!(entry.kind, JobDetailKind::Issue);
            assert!(entry.message.contains(reason), "{entry:?}");
            assert!(!entry.message.contains("private-test-data"));
            assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
        }
        settle(&library);
    };
    check(&job.id);
    let retry = library.retry(job.id).unwrap();
    check(&retry.id);
}

#[cfg(feature = "fixture-probes")]
#[test]
fn generated_video_and_color_managed_camera_metadata_and_previews_are_read_only() {
    use stillharbour_core::library::VIDEO_PLAYBACK_POLICY;
    let fixture = stillharbour_core::library_fixture::LibraryFixture::generate_media().unwrap();
    let data = tempfile::tempdir().unwrap();
    let (_catalog, library) = open(data.path());
    let job = library
        .register(
            fixture.path().to_owned(),
            None,
            "Generated video".into(),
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
    wait(&library, &job.id);
    settle(&library);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(page.total, 3);
    for asset in page.assets {
        assert_eq!(
            asset.metadata_state, "ready",
            "{} {:?}",
            asset.name, asset.metadata_error
        );
        assert_eq!(
            asset.preview_state, "ready",
            "{} {:?}",
            asset.name, asset.preview_error
        );
        assert_eq!((asset.width, asset.height), (Some(64), Some(48)));
        let read = |range, head| {
            library.video_chunk(
                &asset.id,
                &asset.revision,
                VIDEO_PLAYBACK_POLICY,
                range,
                head,
            )
        };
        let detail = library.detail(asset.id.clone()).unwrap();
        let raw: serde_json::Value =
            serde_json::from_str(detail.raw_metadata.as_ref().unwrap()).unwrap();
        let tags = &raw[0];
        if asset.name == "Camera.jpg" {
            assert!(read(None, false).is_err());
            assert!(library.avi_handle(&asset.id, &asset.revision).is_err());
            assert_eq!(asset.camera.as_deref(), Some("Canon Test"));
            assert_eq!(tags["ExposureTime"], 0.008);
            assert_eq!(tags["FNumber"], 2.8);
            assert_eq!(tags["ISO"], 400);
            assert_eq!(tags["LensModel"], "Prime 50mm");
            assert_eq!(tags["FocalLength"], 50.0);
            assert!(
                tags["ProfileDescription"]
                    .as_str()
                    .is_some_and(|name| !name.is_empty())
            );
        } else {
            let file = fs::read(fixture.path().join(&asset.name)).unwrap();
            let head = read(None, true).unwrap();
            assert_eq!(head.total, file.len() as u64);
            assert!(head.bytes.is_empty());
            let end = read(Some("bytes=-16"), false).unwrap();
            assert_eq!(end.bytes, file[file.len() - 16..]);
            assert_eq!(read(Some("bytes=1-5"), false).unwrap().bytes, file[1..6]);
            assert!(read(Some("bytes=200-1"), false).unwrap().span.is_none());
            assert!(
                library
                    .video_chunk(&asset.id, &asset.revision, "wrong", None, false)
                    .is_err()
            );
            assert!(
                library
                    .video_chunk(
                        &asset.id,
                        &"0".repeat(64),
                        VIDEO_PLAYBACK_POLICY,
                        None,
                        false
                    )
                    .is_err()
            );
            assert_eq!(tags["Duration"], 1.0);
            assert_eq!(tags["VideoFrameRate"], 2.0);
            if asset.name == "Pattern.MP4" {
                assert!(library.avi_handle(&asset.id, &asset.revision).is_err());
                assert!(
                    library
                        .avi_frames(&asset.id, &asset.revision, 0, |_| String::new())
                        .is_err()
                );
                assert_eq!(end.mime, "video/mp4");
                let (mut input, mime) = library.external_video(&asset.id, &asset.revision).unwrap();
                assert_eq!(mime, "video/mp4");
                let mut bytes = [0; 8];
                std::io::Read::read_exact(&mut input, &mut bytes).unwrap();
                assert_eq!(&bytes[4..], b"ftyp");
                assert_eq!(
                    read(Some("bytes=0-"), false).unwrap().bytes,
                    file[..2 * 1024 * 1024]
                );
                assert_eq!(tags["VideoCodec"], "H.264");
                assert_eq!(asset.date, "2020-02-29T12:34:56");
            } else {
                assert_eq!(end.mime, "video/x-msvideo");
                assert_eq!(tags["VideoCodec"], "Motion JPEG");
                let encode = |bytes: &[u8]| blake3::hash(bytes).to_hex().to_string();
                let frames = |start| library.avi_frames(&asset.id, &asset.revision, start, encode);
                let batch = frames(0).unwrap().unwrap();
                assert_eq!((batch.count, batch.fps, batch.images.len()), (2, 2., 2));
                assert_ne!(batch.images[0], batch.images[1]);
                assert_eq!(frames(1).unwrap().unwrap().images, batch.images[1..]);
                assert!(frames(2).is_err());
                let stale = "0".repeat(64);
                assert!(library.avi_frames(&asset.id, &stale, 0, encode).is_err());
                assert!(library.avi_handle(&asset.id, &stale).is_err());
                assert!(library.external_video(&asset.id, &stale).is_err());
                assert_eq!(
                    library
                        .external_video(&asset.id, &asset.revision)
                        .unwrap()
                        .1,
                    "video/x-msvideo"
                );
                let mut handle = library.avi_handle(&asset.id, &asset.revision).unwrap();
                let mut bytes = Vec::new();
                std::io::Read::read_to_end(&mut handle, &mut bytes).unwrap();
                assert_eq!(bytes, file);
            }
        }
    }
    assert_eq!(fixture.verify_unchanged().unwrap(), 3);
}

#[test]
fn playback_rejects_changed_and_disconnected_video_sources_between_reads() {
    use stillharbour_core::library::VIDEO_PLAYBACK_POLICY;
    let fixture = tempfile::tempdir().unwrap();
    let source = fixture.path().join("generated");
    fs::create_dir(&source).unwrap();
    let path = source.join("clip.MP4");
    fs::write(&path, include_bytes!("fixtures/generated-playback.mp4")).unwrap();
    let data = tempfile::tempdir().unwrap();
    let (_catalog, library) = open(data.path());
    let job = library
        .register(
            source.clone(),
            None,
            "Generated movie".into(),
            RootMode::Referenced,
            ScanFilter {
                extensions: vec!["mp4".into()],
                ..Default::default()
            },
        )
        .unwrap();
    wait(&library, &job.id);
    settle(&library);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    let asset = &page.assets[0];
    let read = || {
        library.video_chunk(
            &asset.id,
            &asset.revision,
            VIDEO_PLAYBACK_POLICY,
            Some("bytes=0-1"),
            false,
        )
    };
    assert_eq!(read().unwrap().bytes.len(), 2);
    let raw = library
        .detail(asset.id.clone())
        .unwrap()
        .raw_metadata
        .unwrap();
    let tags: serde_json::Value = serde_json::from_str(&raw).unwrap();
    assert_eq!(tags[0]["AudioCodec"], "AAC");
    let diagnose = || {
        library
            .playback_status(&asset.id, &asset.revision)
            .unwrap()
            .state
    };
    #[cfg(not(feature = "ffmpeg-probe"))]
    {
        assert_eq!(diagnose(), PlaybackStage::Unsupported);
        assert!(
            library
                .prepare_playback(&asset.id, &asset.revision)
                .is_err()
        );
        assert!(library.cancel_playback("job").is_err());
        assert!(
            library
                .video_chunk(
                    &asset.id,
                    &asset.revision,
                    "compatibility-mp4-v1",
                    None,
                    true
                )
                .is_err()
        );
    }
    let offline = fixture.path().join("offline");
    fs::rename(&source, &offline).unwrap();
    assert!(read().is_err());
    assert_eq!(diagnose(), PlaybackStage::Unavailable);
    fs::rename(&offline, &source).unwrap();
    fs::write(&path, b"generated replacement").unwrap();
    assert!(read().is_err());
    assert_eq!(diagnose(), PlaybackStage::Unavailable);
    assert_eq!(fs::read(&path).unwrap(), b"generated replacement");
}

#[test]
fn default_scan_indexes_mobile_clips_and_caches_posters_without_changing_sources() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let clips: [(&str, &[u8], &str); 3] = [
        (
            "phone.3Gp",
            include_bytes!("fixtures/generated-avc.3gp"),
            "video/3gpp",
        ),
        (
            "second.3G2",
            include_bytes!("fixtures/generated-avc.3g2"),
            "video/3gpp2",
        ),
        (
            "movie.M4V",
            include_bytes!("fixtures/generated-avc.m4v"),
            "video/mp4",
        ),
    ];
    for (name, bytes, _) in clips {
        fs::write(source.path().join(name), bytes).unwrap();
    }
    let (_catalog, library) = open(data.path());
    let job = library
        .register(
            source.path().to_owned(),
            None,
            "Generated mobile clips".into(),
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
    wait(&library, &job.id);
    settle(&library);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(page.assets.len(), clips.len());
    for (name, bytes, mime) in clips {
        let item = page.assets.iter().find(|item| item.name == name).unwrap();
        assert_eq!(item.metadata_state, "ready", "{:?}", item.metadata_error);
        assert_eq!(item.preview_state, "ready", "{:?}", item.preview_error);
        assert_eq!((item.width, item.height), (Some(64), Some(48)));
        let chunk = library
            .video_chunk(
                &item.id,
                &item.revision,
                stillharbour_core::library::VIDEO_PLAYBACK_POLICY,
                Some("bytes=4-11"),
                false,
            )
            .unwrap();
        assert_eq!(chunk.mime, mime);
        assert_eq!(chunk.bytes, bytes[4..12]);
        assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
    }
}

#[test]
fn default_media_scan_keeps_uppercase_videos_with_unsupported_content() {
    let source = tempfile::tempdir().unwrap();
    let data = tempfile::tempdir().unwrap();
    let bytes = b"generated unsupported video bytes; preserve unchanged";
    let names = [
        "clip.MP4",
        "movie.MOV",
        "phone.3GP",
        "clip.3G2",
        "movie.M4V",
    ];
    for name in names {
        fs::write(source.path().join(name), bytes).unwrap();
    }
    let (_catalog, library) = open(data.path());
    let job = library
        .register(
            source.path().to_owned(),
            None,
            "Generated video defaults".into(),
            RootMode::Referenced,
            ScanFilter {
                extensions: DEFAULT_PHOTO_EXTENSIONS
                    .iter()
                    .map(|e| e.to_string())
                    .collect(),
                ..ScanFilter::default()
            },
        )
        .unwrap();
    wait(&library, &job.id);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(page.total as usize, names.len());
    settle(&library);
    for name in names {
        let asset = page.assets.iter().find(|asset| asset.name == name).unwrap();
        assert!(
            library
                .video_chunk(
                    &asset.id,
                    &asset.revision,
                    stillharbour_core::library::VIDEO_PLAYBACK_POLICY,
                    None,
                    false
                )
                .is_err()
        );
        assert_eq!(fs::read(source.path().join(name)).unwrap(), bytes);
    }
}

#[test]
fn missing_and_replaced_ntfs_roots_retain_inventory_and_require_identity_match() {
    let fixture = tempfile::tempdir().unwrap();
    let source = fixture.path().join("source");
    let offline = fixture.path().join("offline-owned-source");
    fs::create_dir(&source).unwrap();
    image::RgbImage::from_pixel(32, 24, image::Rgb([70, 40, 100]))
        .save(source.join("photo.png"))
        .unwrap();
    let baseline = fs::read(source.join("photo.png")).unwrap();
    let data = tempfile::tempdir().unwrap();
    let (catalog, library) = open(data.path());
    let job = library
        .register(
            source.clone(),
            None,
            "Generated offline control".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &job.id);
    settle(&library);
    let root_id = library.status().unwrap().roots[0].id.clone();
    let expected_path = source.canonicalize().unwrap();
    let mut opened = false;
    library
        .open_library_folder(root_id.clone(), |path| {
            assert_eq!(path, expected_path);
            opened = true;
            Ok(())
        })
        .unwrap();
    assert!(opened);
    let must_not_open = |_: &Path| -> stillharbour_core::domain::Result<()> {
        panic!("Unverified library reached the folder opener")
    };
    assert!(
        library
            .open_library_folder("unknown".into(), must_not_open)
            .is_err()
    );
    assert!(
        serde_json::from_value::<LibraryRequest>(serde_json::json!({
            "kind": "open_library_folder", "root_id": root_id, "path": expected_path,
        }))
        .is_err()
    );
    let destination = tempfile::tempdir().unwrap();
    let destination_review = || {
        let ids = library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .assets
            .into_iter()
            .map(|asset| asset.id)
            .collect::<Vec<_>>();
        let template = stillharbour_core::organization::OrganizationTemplate {
            pattern: "{original_stem}.{ext}".into(),
            event: String::new(),
            missing_date: stillharbour_core::organization::MissingDatePolicy::Undated,
            filename_stem_case: None,
        };
        let preview = library
            .organization_preview(ids.clone(), template.clone())
            .unwrap();
        let handle = filesystem::open_directory_readonly(destination.path()).unwrap();
        let expected = (
            filesystem::identity(&handle).unwrap(),
            stillharbour_core::library::native::volume_token(&handle).unwrap(),
        );
        drop(handle);
        library.organization_destination(
            ids,
            template,
            preview.fingerprint,
            destination.path().to_owned(),
            expected,
        )
    };
    // External fixture changes only, under this run's owned parent.
    fs::rename(&source, &offline).unwrap();
    assert!(
        library
            .open_library_folder(root_id.clone(), must_not_open)
            .is_err()
    );
    assert_eq!(library.status().unwrap().roots[0].availability, "offline");
    assert!(destination_review().is_err());
    assert_eq!(
        library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .total,
        1
    );
    assert!(
        library
            .scan(root_id.clone(), ScanFilter::default())
            .is_err()
    );
    fs::create_dir(&source).unwrap();
    assert_eq!(
        library
            .open_library_folder(root_id.clone(), must_not_open)
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    assert_eq!(
        library.status().unwrap().roots[0].availability,
        "needs_relink"
    );
    assert_eq!(destination_review().unwrap_err().code, ErrorCode::Conflict);
    assert_eq!(
        library
            .scan(root_id.clone(), ScanFilter::default())
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
    assert_eq!(
        library
            .query(AssetQuery::default(), None, 240)
            .unwrap()
            .total,
        1
    );
    fs::remove_dir(&source).unwrap(); // only the positively owned, empty replacement
    fs::rename(&offline, &source).unwrap();
    let job = library
        .scan(root_id.clone(), ScanFilter::default())
        .unwrap();
    wait(&library, &job.id);
    settle(&library);
    assert_eq!(library.status().unwrap().roots[0].id, root_id);
    assert_eq!(fs::read(source.join("photo.png")).unwrap(), baseline);
    library.cancel_all();
    drop(library);
    drop(catalog);
}

#[test]
#[cfg(feature = "fixture-probes")]
fn shared_desktop_fixture_uses_valid_windows_names_and_preserves_its_baseline() {
    let fixture = stillharbour_core::library_fixture::LibraryFixture::generate().unwrap();
    assert!(fixture.verify_unchanged().unwrap() > 20);
}
