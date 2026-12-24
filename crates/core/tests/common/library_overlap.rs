use super::{open, wait};
use std::fs;
use stillharbour_core::{
    domain::ErrorCode,
    library::model::{AssetQuery, RootMode, ScanFilter},
};

#[test]
fn case_aliases_cannot_register_or_scan_application_owned_data() {
    let owned = tempfile::tempdir().unwrap();
    let parent = owned.path().join("LibraryCase");
    let data = parent.join("ManagedData");
    let photos = parent.join("Photos");
    fs::create_dir(&parent).unwrap();
    fs::create_dir(&data).unwrap();
    fs::create_dir(&photos).unwrap();
    let (_catalog, library) = open(&data);
    let original = photos.join("original.png");
    let cache = data.join("cache.png");
    image::RgbImage::from_pixel(16, 12, image::Rgb([10, 20, 30]))
        .save(&original)
        .unwrap();
    image::RgbImage::from_pixel(16, 12, image::Rgb([30, 20, 10]))
        .save(&cache)
        .unwrap();
    let before = [fs::read(&original).unwrap(), fs::read(&cache).unwrap()];

    // Always test the native names, and include case aliases on volumes
    // where they resolve. Reject both directions of overlap before scanning.
    let alias = owned.path().join("LIBRARYCASE");
    let managed_alias = parent.join("MANAGEDDATA");
    let mut blocked = vec![parent.clone(), data.clone(), data.join("thumbnails")];
    if managed_alias.exists() {
        blocked.push(managed_alias.join("thumbnails"));
    }
    if alias.exists() {
        blocked.push(alias.clone());
    }
    for path in blocked {
        let error = library
            .register(
                path,
                None,
                "Overlapping library".into(),
                RootMode::Referenced,
                ScanFilter::default(),
            )
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidInput);
    }
    let status = library.status().unwrap();
    assert!(status.roots.is_empty());
    assert!(status.jobs.is_empty());
    let job = library
        .register(
            if alias.exists() {
                alias.join("Photos")
            } else {
                photos
            },
            None,
            "Separate photo folder".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap();
    wait(&library, &job.id);
    #[cfg(windows)]
    super::settle(&library);
    let page = library.query(AssetQuery::default(), None, 240).unwrap();
    assert_eq!(page.total, 1);
    assert_eq!(page.assets[0].name, "original.png");
    assert_eq!(
        [fs::read(original).unwrap(), fs::read(cache).unwrap()],
        before
    );
}
