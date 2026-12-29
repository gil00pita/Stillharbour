use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Default media discovery preset (legacy constant name), not a decoder promise.
pub const DEFAULT_PHOTO_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "jfif", "heic", "heif", "hif", "png", "tif", "tiff", "webp", "avif", "gif",
    "bmp", "dng", "cr3", "cr2", "crw", "nef", "nrw", "arw", "sr2", "srf", "raf", "orf", "rw2",
    "raw", "pef", "srw", "x3f", "3fr", "fff", "iiq", "rwl", "mp4", "mov", "avi", "m4v", "3gp",
    "3g2",
];

pub fn still_extensions() -> Vec<&'static str> {
    use crate::media::PreviewFormat;
    DEFAULT_PHOTO_EXTENSIONS
        .iter()
        .copied()
        .filter(|ext| !matches!(PreviewFormat::from_extension(ext), PreviewFormat::Video))
        .collect()
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum OrganizationProtectionBlocker {
    BackupActive,
    SyncActive,
    BackupRecoveryRequired,
    SyncRecoveryRequired,
    BackupScheduled,
}

/// A point-in-time prerequisite observation, never mutation authorization.
#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OrganizationProtectionStatus {
    pub blockers: Vec<OrganizationProtectionBlocker>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RootMode {
    Referenced,
    Managed,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScanFilter {
    pub version: u32,
    pub include_globs: Vec<String>,
    pub exclude_globs: Vec<String>,
    pub excluded_folders: Vec<String>,
    pub extensions: Vec<String>,
    pub include_hidden_files: bool,
    pub include_hidden_folders: bool,
    pub min_bytes: Option<String>,
    pub max_bytes: Option<String>,
    pub from_date: Option<String>,
    pub through_date: Option<String>,
}

impl Default for ScanFilter {
    fn default() -> Self {
        Self {
            version: 1,
            include_globs: vec![],
            exclude_globs: vec![],
            excluded_folders: vec![],
            extensions: vec![],
            include_hidden_files: false,
            include_hidden_folders: false,
            min_bytes: None,
            max_bytes: None,
            from_date: None,
            through_date: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LibraryRoot {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub preparing_previews: Option<bool>,
    pub id: String,
    pub label: String,
    pub display_path: String,
    pub mode: RootMode,
    pub is_base: bool,
    pub availability: String,
    pub filter: ScanFilter,
    pub last_scan: Option<String>,
    pub file_count: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum JobKind {
    #[default]
    Scan,
    Thumbnails,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ScanJob {
    #[serde(default)]
    #[ts(optional)]
    pub kind: Option<JobKind>,
    pub id: String,
    pub root_id: String,
    pub state: String,
    #[serde(default)]
    #[ts(optional)]
    pub total_files: Option<u32>,
    #[serde(default)]
    #[ts(optional)]
    pub processed_files: Option<u32>,
    pub discovered: u32,
    pub indexed: u32,
    pub skipped: u32,
    pub errors: u32,
    pub message: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RootMonitor {
    pub root_id: String,
    pub mode: String,
    pub message: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LibraryChangeKind {
    Added,
    Moved,
    Updated,
    Removed,
    Reappeared,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LibraryChange {
    pub version: u32,
    pub sequence: String,
    pub root_id: String,
    pub root_label: String,
    pub asset_id: Option<String>,
    pub entry_kind: String,
    pub kind: LibraryChangeKind,
    pub previous_native: Option<String>,
    pub native_path: Option<String>,
    pub previous_path: Option<String>,
    pub path: Option<String>,
    pub previous_revision: Option<String>,
    pub revision: Option<String>,
    pub observed_at: String,
    pub scan_id: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LibraryChangePage {
    pub changes: Vec<LibraryChange>,
    pub next_before: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum PlaybackStage {
    Unavailable,
    Unsupported,
    CanPrepare,
    Preparing,
    Ready,
    Failed,
    Canceled,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatus {
    pub asset_id: String,
    pub revision: String,
    pub job_id: Option<String>,
    pub state: PlaybackStage,
    pub message: String,
    pub policy: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AviAction {
    Start { asset_id: String, revision: String },
    Poll,
    Pause,
    Resume,
    Seek { millis: u32 },
    Mute { muted: bool },
    Stop,
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AviFrames {
    pub images: Vec<String>,
    pub count: u32,
    pub fps: f64,
    pub has_audio: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ActivityAction {
    Pause,
    Resume,
    MoveUp,
    MoveDown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ActivityState {
    Running,
    PauseRequested,
    Queued,
    Paused,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct ActivityEntry {
    pub id: String,
    pub state: ActivityState,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LibraryStatus {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub activity_queue: Option<Vec<ActivityEntry>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub backup_active: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub folder_sync_active: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub playback_job: Option<PlaybackStatus>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub inspection_jobs: Option<Vec<crate::inspection::model::InspectionJob>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub import_destination: Option<ImportDestinationPreference>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub original_jobs: Option<Vec<crate::operations::original_jobs::OriginalOperationJob>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub copy_jobs: Option<Vec<crate::operations::CopyWorkflowJob>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub monitoring: Option<Vec<RootMonitor>>,
    pub roots: Vec<LibraryRoot>,
    pub jobs: Vec<ScanJob>,
    pub revision: String,
    pub preview_generation: String,
    pub metadata_available: bool,
    pub preview_available: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportDestinationPreference {
    pub catalog_id: String,
    pub root_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum JobDetailKind {
    Skipped,
    Issue,
    SkippedWithIssue,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct JobDetailEntry {
    pub kind: JobDetailKind,
    pub path: String,
    pub message: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct JobDetail {
    pub job: ScanJob,
    pub entries: Vec<JobDetailEntry>,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct FolderEntry {
    pub path: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetQuery {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub metadata_issue: Option<super::catalog_metadata::model::MetadataIssue>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub camera: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub place_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub album_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub rejected: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub min_rating: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub tag_descendants: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub map_cell: Option<super::geography::MapCell>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub map_bounds: Option<super::geography::MapBounds>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional = nullable)]
    pub location: Option<super::geography::LocationFilter>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub defer_pending_previews: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub directory_id: Option<String>,
    pub root_id: Option<String>,
    pub folder: String,
    pub name: String,
    pub from_date: String,
    pub through_date: String,
    pub min_bytes: String,
    pub max_bytes: String,
    pub extension: String,
    pub favorites_only: bool,
    pub tag: String,
    pub sort: String,
    pub include_missing: bool,
}

impl Default for AssetQuery {
    fn default() -> Self {
        Self {
            metadata_issue: None,
            camera: None,
            place_id: None,
            album_id: None,
            rejected: None,
            min_rating: None,
            tag_descendants: None,
            map_cell: None,
            map_bounds: None,
            location: None,
            defer_pending_previews: None,
            directory_id: None,
            root_id: None,
            folder: String::new(),
            name: String::new(),
            from_date: String::new(),
            through_date: String::new(),
            min_bytes: String::new(),
            max_bytes: String::new(),
            extension: String::new(),
            favorites_only: false,
            tag: String::new(),
            sort: "capture".into(),
            include_missing: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PhotoRotation {
    pub version: u32,
    pub turns: u8,
    pub source_changed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MergeFace {
    pub photo: ReviewedFace,
    pub previous: Option<String>,
}

/// A reviewed position in the current rotated, centred preview square.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReviewedFace {
    pub id: String,
    pub revision: String,
    pub rotation_version: u32,
    pub region: [f64; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct NamedFace {
    pub name: String,
    pub region: [f64; 4],
}

/// Volatile detection results only. No pixels, descriptors, labels or approval.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CachedMatch {
    pub key: String,
    pub region: [f64; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CachedPhoto {
    pub id: String,
    pub revision: String,
    pub rotation_version: u32,
    pub faces: Vec<CachedMatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CachedPersonPhoto {
    pub asset: AssetSummary,
    pub named_faces: Vec<NamedFace>,
    pub faces: Vec<CachedMatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PeopleCachePage {
    pub checked: u32,
    pub photos: Vec<CachedPersonPhoto>,
    pub next: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeopleDetection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cache_key: Option<String>,
    pub id: String,
    pub revision: String,
    pub rotation_version: u32,
    pub group: u32,
    pub region: [f64; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeopleCheckpoint {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub rescan_all: Option<bool>,
    pub root_id: Option<String>,
    pub cursor: Option<String>,
    pub processed: Vec<String>,
    pub offset: u32,
    pub checked: u32,
    pub total: u32,
    pub scanned: u32,
    pub skipped: u32,
    pub omitted: u32,
    pub detections: Vec<PeopleDetection>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AssetSummary {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub rotation: Option<PhotoRotation>,
    pub id: String,
    pub root_id: String,
    pub name: String,
    pub relative_path: String,
    pub folder: String,
    pub extension: String,
    pub detected_format: Option<String>,
    pub bytes: String,
    pub date: String,
    pub date_source: String,
    pub raw_date: Option<String>,
    pub offset: Option<String>,
    pub modified_at: Option<String>,
    pub born_at: Option<String>,
    pub added_at: String,
    pub revision: String,
    pub presence: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub camera: Option<String>,
    pub metadata_state: String,
    pub metadata_error: Option<String>,
    pub preview_state: String,
    pub preview_error: Option<String>,
    pub favorite: bool,
    pub rating: u8,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AssetDetail {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub corrections: Option<super::catalog_metadata::model::CorrectionDetail>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub named_faces: Option<Vec<NamedFace>>,
    pub asset: AssetSummary,
    pub root: LibraryRoot,
    pub raw_metadata: Option<String>,
    pub companions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AssetNeighbors {
    pub previous: Option<AssetSummary>,
    pub next: Option<AssetSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AssetPage {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub start_index: Option<u32>,
    pub assets: Vec<AssetSummary>,
    pub next_cursor: Option<String>,
    pub total: u32,
    pub revision: String,
}

/// Wire version 1 removes repeated object keys without dropping table/viewer fields.
/// Keep field order stable; changing it requires a new format version and decoder.
#[derive(Debug, Serialize, Deserialize, TS)]
pub struct PackedAsset(
    pub String,         // id
    pub String,         // root_id
    pub String,         // name
    pub String,         // relative_path
    pub String,         // folder
    pub String,         // extension
    pub Option<String>, // detected_format
    pub String,         // bytes
    pub String,         // date
    pub String,         // date_source
    pub Option<String>, // raw_date
    pub Option<String>, // offset
    pub Option<String>, // modified_at
    pub Option<String>, // born_at
    pub String,         // added_at
    pub String,         // revision
    pub String,         // presence
    pub Option<u32>,    // width
    pub Option<u32>,    // height
    pub Option<String>, // camera
    pub String,         // metadata_state
    pub Option<String>, // metadata_error
    pub String,         // preview_state
    pub Option<String>, // preview_error
    pub bool,           // favorite
    pub u8,             // rating
    pub Vec<String>,    // tags
);
impl From<AssetSummary> for PackedAsset {
    fn from(asset: AssetSummary) -> Self {
        Self(
            asset.id,
            asset.root_id,
            asset.name,
            asset.relative_path,
            asset.folder,
            asset.extension,
            asset.detected_format,
            asset.bytes,
            asset.date,
            asset.date_source,
            asset.raw_date,
            asset.offset,
            asset.modified_at,
            asset.born_at,
            asset.added_at,
            asset.revision,
            asset.presence,
            asset.width,
            asset.height,
            asset.camera,
            asset.metadata_state,
            asset.metadata_error,
            asset.preview_state,
            asset.preview_error,
            asset.favorite,
            asset.rating,
            asset.tags,
        )
    }
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PackedAssetPage {
    // Sparse metadata keeps the v1 rows and unrotated pages unchanged.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub rotations: Option<std::collections::BTreeMap<String, PhotoRotation>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub start_index: Option<u32>,
    pub format: u8,
    pub rows: Vec<PackedAsset>,
    pub next_cursor: Option<String>,
    pub total: u32,
    pub revision: String,
}
impl From<AssetPage> for PackedAssetPage {
    fn from(page: AssetPage) -> Self {
        let rotations: std::collections::BTreeMap<_, _> = page
            .assets
            .iter()
            .filter_map(|asset| {
                asset
                    .rotation
                    .clone()
                    .map(|rotation| (asset.id.clone(), rotation))
            })
            .collect();
        Self {
            rotations: (!rotations.is_empty()).then_some(rotations),
            start_index: page.start_index,
            format: 1,
            rows: page.assets.into_iter().map(Into::into).collect(),
            next_cursor: page.next_cursor,
            total: page.total,
            revision: page.revision,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DateBucket {
    pub year: String,
    pub count: u32,
    pub months: Vec<MonthBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MonthBucket {
    pub period: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SelectionToken {
    pub id: String,
    pub count: u32,
    pub revision: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AnnotationPatch {
    pub favorite: Option<bool>,
    pub rating: Option<u8>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AssetSelection {
    Ids { ids: Vec<String> },
    Token { id: String },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ThumbnailKey {
    pub asset_id: String,
    pub revision: String,
    pub edge: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ThumbnailResult {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub fallback_edge: Option<u32>,
    pub asset_id: String,
    pub revision: String,
    pub edge: u32,
    pub state: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AssetSeekPosition {
    Before,
    At,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDirectory {
    pub id: String,
    pub name: String,
    pub state: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum DirectoryEntry {
    Folder {
        directory: CatalogDirectory,
    },
    File {
        asset: Box<AssetSummary>,
        media: bool,
    },
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryPage {
    pub directory: CatalogDirectory,
    pub ancestors: Vec<CatalogDirectory>,
    pub entries: Vec<DirectoryEntry>,
    pub total: u32,
    pub previous_cursor: Option<String>,
    pub next_cursor: Option<String>,
    pub revision: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum MaintenanceTarget {
    Library { root_id: String },
    PreviewCache,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MaintenancePreview {
    pub id: String,
    pub target: MaintenanceTarget,
    pub root_label: Option<String>,
    pub root_display_path: Option<String>,
    pub asset_count: u32,
    pub cached_previews: u32,
    pub cache_bytes: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MaintenanceResult {
    pub removed_root_id: Option<String>,
    pub cleared_entries: u32,
}

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum ViewerAction {
    RecognizeText,
    PreviewPng,
    SetBackground,
    SetLockScreen,
    OpenDefault,
    OpenWith,
}

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ShareSource {
    Photo {
        id: String,
        revision: String,
        rotation_version: u32,
    },
    Selection {
        selection: AssetSelection,
        count: u32,
    },
    Album {
        query: Box<AssetQuery>,
        count: u32,
    },
}

#[derive(Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ShareDraft {
    pub id: String,
    pub previews: Vec<String>,
    pub origin: Option<String>,
}

impl std::fmt::Debug for ShareDraft {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("ShareDraft [redacted]")
    }
}

#[derive(Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ShareAccess {
    pub password: Option<String>,
    pub expires: Option<String>,
    pub download: bool,
    pub upload: bool,
}

impl std::fmt::Debug for ShareAccess {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("ShareAccess [redacted]")
    }
}

#[derive(Deserialize, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct WebLoginPassword {
    pub password: String,
}

impl std::fmt::Debug for WebLoginPassword {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("WebLoginPassword [redacted]")
    }
}

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WebServerStatus {
    pub enabled: bool,
    pub password_set: bool,
    pub configured_origin: Option<String>,
    pub local_port: Option<u16>,
}

#[derive(Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GuestUpload {
    pub id: String,
    pub gallery: String,
    pub preview: String,
}

impl std::fmt::Debug for GuestUpload {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("GuestUpload [redacted]")
    }
}

#[derive(Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SharedPhoto {
    pub name: String,
    pub preview: String,
}

impl std::fmt::Debug for SharedPhoto {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SharedPhoto [redacted]")
    }
}

#[derive(Clone, Deserialize, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SharedLink {
    pub id: String,
    pub album: Option<String>,
    pub cover: SharedPhoto,
    pub title: String,
    pub count: u32,
    pub url: String,
    pub passcode: Option<String>,
    pub password_required: bool,
    pub download: bool,
    pub upload: bool,
    pub expires: String,
    pub opens: u32,
    pub last_opened: Option<String>,
    /// False for a saved record whose link has ended and cannot be used again.
    pub active: bool,
}

impl std::fmt::Debug for SharedLink {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SharedLink [redacted]")
    }
}

#[derive(Debug, Deserialize, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum LibraryRequest {
    ActivityControl {
        job_id: String,
        action: ActivityAction,
    },
    PeopleCachePage {
        root_id: Option<String>,
        after: Option<String>,
    },
    PeopleCacheHits {
        asset_ids: Vec<String>,
    },
    CachePeoplePhoto {
        id: String,
        photo: CachedPhoto,
    },
    ClearPeopleCache {
        root_id: Option<String>,
    },
    BeginPeopleScan {},
    PollPeopleScan {
        id: String,
    },
    EndPeopleScan {
        id: String,
    },
    ReadPeopleScan {},
    SavePeopleScan {
        checkpoint: Option<Box<PeopleCheckpoint>>,
    },
    WebServerStatus,
    SetWebPassword {
        login: WebLoginPassword,
    },
    EnableWebServer {
        origin: Option<String>,
        local_port: u16,
    },
    DisableWebServer,
    SharePrepare {
        source: ShareSource,
        #[serde(default)]
        origin: Option<String>,
    },
    ShareDiscard {
        id: String,
    },
    SharePublish {
        id: String,
        origin: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        local_port: Option<u16>,
        title: String,
        days: u32,
        protected: bool,
        access: Option<ShareAccess>,
    },
    ShareInbox,
    ShareOpenUpload {
        id: String,
    },
    ShareDiscardUpload {
        id: String,
    },
    ShareList,
    ShareContents {
        id: String,
    },
    ShareExtend {
        id: String,
        expected_expires: String,
        expires: String,
    },
    ShareRevoke {
        id: String,
    },
    PlaybackStatus {
        asset_id: String,
        revision: String,
    },
    AviFrames {
        asset_id: String,
        revision: String,
        start: u32,
    },
    OpenVideoInVlc {
        asset_id: String,
        revision: String,
    },
    AviControl {
        session: String,
        action: AviAction,
    },
    PreparePlayback {
        asset_id: String,
        revision: String,
    },
    CancelPlayback {
        job_id: String,
    },
    ViewerFullscreen {
        enabled: bool,
    },
    ViewerAction {
        key: ThumbnailKey,
        rotation_version: u32,
        action: ViewerAction,
    },
    Places {
        text: String,
        selected_id: Option<String>,
    },
    MetadataExportCancel,
    MetadataExportPreview {
        export_kind: super::metadata_export::model::MetadataExportKind,
        selection: Option<AssetSelection>,
        expected_count: u32,
        selection_id: String,
    },
    MetadataExportSave {
        id: String,
        digest: String,
        selection_id: String,
    },
    CatalogMetadata {
        request: super::catalog_metadata::model::CatalogMetadataRequest,
    },
    MapView {
        query: AssetQuery,
        bounds: super::geography::MapBounds,
        zoom: u8,
    },
    BackupSync {
        request: crate::backup::sync::SyncRequest,
    },
    BackupSnapshots {
        request: crate::backup::snapshots::SnapshotRequest,
    },
    BackupCredentialEnroll {
        purpose: crate::backup::credentials::CredentialPurpose,
        destination: Option<crate::backup::snapshots::SnapshotDestinationInput>,
    },
    BackupCredentialExport {
        profile_id: String,
    },
    BackupCredentialUnlock {
        profile_id: String,
        purpose: crate::backup::credentials::CredentialPurpose,
    },
    BackupProfiles {},
    BackupProfileRebind {
        prior_id: String,
        selection_id: String,
        label: String,
        reviewed: bool,
    },
    BackupComparisonPreview {
        run_id: String,
        entry_id: String,
        side: crate::backup::comparison::ComparisonSide,
    },
    BackupProfileSave {
        selection_id: String,
        label: String,
    },
    BackupProfileCompare {
        profile_id: String,
        mode: crate::backup::comparison::CompareMode,
    },
    BackupComparisonLatest {},
    BackupComparisonHistory {},
    BackupCompareStart {
        selection_id: String,
        mode: crate::backup::comparison::CompareMode,
    },
    BackupComparison {
        run_id: String,
    },
    BackupComparisonPage {
        run_id: String,
        offset: u32,
        #[serde(default)]
        #[ts(optional)]
        category: Option<crate::backup::comparison::ComparisonCategory>,
    },
    BackupCompareCancel {
        run_id: String,
    },
    InspectionIssues {
        job_id: String,
        after: Option<String>,
    },
    InspectionKeeperLatest {
        job_id: String,
        group_id: String,
    },
    InspectionKeeperReview {
        input: crate::inspection::KeeperReviewInput,
    },
    InspectionStart {
        input: crate::inspection::model::InspectionInput,
    },
    InspectionJob {
        job_id: String,
    },
    InspectionJobs {},
    InspectionCancel {
        job_id: String,
    },
    InspectionFindings {
        job_id: String,
        after: Option<String>,
    },
    InspectionGroups {
        job_id: String,
        after: Option<String>,
    },
    InspectionGroupMembers {
        job_id: String,
        group_id: String,
        after: Option<String>,
    },
    InspectionReport {
        job_id: String,
    },
    InspectionFolders {
        job_id: String,
        parent_id: String,
        after: Option<String>,
    },
    OrganizationImportDestinationSet {
        catalog_id: String,
        root_id: Option<String>,
    },
    OrganizationTemplates {},
    OrganizationTemplateSave {
        save: crate::operations::TemplateSave,
    },
    OrganizationPlans {
        before: Option<String>,
    },
    OrganizationPlan {
        plan_id: String,
    },
    OrganizationPlanCreate {
        selection_id: String,
        draft: crate::operations::PlanDraftInput,
    },
    OrganizationPlanExport {
        plan_id: String,
        format: crate::operations::PlanExportFormat,
    },
    OrganizationPlanSaveExport {
        selection_id: String,
        plan_id: String,
        format: crate::operations::PlanExportFormat,
    },
    OrganizationDestination {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        destination_root_id: Option<String>,
        selection_id: String,
        asset_ids: Vec<String>,
        template: crate::organization::OrganizationTemplate,
        preview_fingerprint: String,
    },
    OrganizationCompanions {
        asset_id: String,
    },
    OrganizationBundleInventory {
        asset_id: String,
        source_revision: String,
    },
    OrganizationBundleConfirm {
        input: crate::operations::BundleConfirmationInput,
    },
    OrganizationCopyManifest {
        input: crate::operations::CopyManifestInput,
    },
    OrganizationCopyManifestOpen {
        plan_id: String,
        manifest_id: String,
    },
    OrganizationCopyAssessment {
        plan_id: String,
        manifest_id: String,
    },
    OrganizationImportComparisonStart {
        input: crate::operations::ImportComparisonInput,
    },
    OrganizationImportPlanCreate {
        input: crate::operations::ImportPlanInput,
    },
    OrganizationImportHistory {
        plan_id: String,
        manifest_id: String,
    },
    OrganizationImportSavedPlans {
        plan_id: String,
    },
    OrganizationImportSkipApprove {
        input: crate::operations::ImportSkipApprovalInput,
    },
    OrganizationImportSkipStart {
        input: crate::operations::ImportSkipStartInput,
    },
    OrganizationImportSession {
        plan_id: String,
        session_id: String,
    },
    OrganizationImportSessionCancel {
        plan_id: String,
        session_id: String,
    },
    OrganizationImportSessionDiscard {
        plan_id: String,
        session_id: String,
    },
    OrganizationImportPlanOpen {
        plan_id: String,
        import_plan_id: String,
    },
    OrganizationImportCopyReview {
        plan_id: String,
        import_plan_id: String,
        selection_id: String,
    },
    OrganizationImportCopyReceipt {
        job_id: String,
    },
    OrganizationImportIndexOutput {
        job_id: String,
        selection_id: String,
    },
    OrganizationImportPlanRelease {
        plan_id: String,
        import_plan_id: String,
    },
    OrganizationImportComparisonJob {
        job_id: String,
    },
    OrganizationImportComparisonCancel {
        job_id: String,
    },
    OrganizationImportComparisonDiscard {
        job_id: String,
    },
    OrganizationOriginalHistory {
        job_id: String,
    },
    OrganizationCopyCapabilities {},
    OrganizationCopyEffectMatch {
        plan_id: String,
        manifest_id: String,
        selection_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        source_root_id: Option<String>,
    },
    OrganizationCopyPreparationReopen {
        job_id: String,
        selection_id: String,
    },
    OrganizationCopyReviewCreate {
        plan_id: String,
        manifest_id: String,
        selection_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        source_root_id: Option<String>,
    },
    OrganizationCopyReview {
        review_id: String,
        selection_id: String,
    },
    OrganizationCopyApprove {
        input: crate::operations::CopyApprovalInput,
        selection_id: String,
    },
    OrganizationCopyStart {
        input: crate::operations::CopyStartInput,
        selection_id: String,
    },
    OrganizationCopyJob {
        job_id: String,
    },
    OrganizationCopyCancel {
        job_id: String,
    },
    OrganizationCopyIo {},
    OrganizationCopySetIo {
        aggregate_bytes_per_second: Option<String>,
        byte_io_paused: Option<bool>,
    },
    OrganizationCopyDiscard {
        review_id: String,
    },
    OrganizationCopyInspect {
        review_id: String,
        selection_id: String,
    },
    OrganizationCopyRecoveryInspect {
        job_id: String,
        selection_id: String,
    },
    OrganizationCopyContinuationReview {
        job_id: String,
        selection_id: String,
    },
    OrganizationCopyContinuationApprove {
        input: crate::operations::CopyApprovalInput,
        selection_id: String,
    },
    OrganizationCopyContinuationStart {
        input: crate::operations::CopyStartInput,
        selection_id: String,
    },
    OrganizationCopyContinuationDiscard {
        review_id: String,
    },
    OrganizationBundleReviews {
        plan_id: String,
        asset_id: String,
    },
    OrganizationProtectionStatus {},
    OrganizationLibraryStart {
        template: crate::organization::OrganizationTemplate,
    },
    OrganizationTemplateExamples {
        template: crate::organization::OrganizationTemplate,
    },
    OrganizationLibraryQuery {
        preview_id: String,
        offset: u32,
        query: crate::organization::OrganizationPreviewQuery,
    },
    OrganizationLibraryAdvance {
        preview_id: String,
    },
    OrganizationLibraryPage {
        preview_id: String,
        offset: u32,
    },
    OrganizationLibraryDiscard {
        preview_id: String,
    },
    OrganizationPreview {
        asset_ids: Vec<String>,
        template: crate::organization::OrganizationTemplate,
    },
    Changes {
        before: Option<String>,
        limit: u32,
    },
    BrowseDirectory {
        root_id: String,
        directory_id: Option<String>,
        name: String,
        cursor: Option<String>,
        limit: u32,
    },
    PrepareMaintenance {
        target: MaintenanceTarget,
    },
    ApplyMaintenance {
        plan_id: String,
    },
    SeekIndex {
        query: AssetQuery,
        index: u32,
        limit: u32,
    },
    SeekAsset {
        query: AssetQuery,
        asset_id: String,
        position: AssetSeekPosition,
        limit: u32,
    },
    Status {},
    SaveAndScan {
        selection_id: String,
        label: String,
        mode: RootMode,
        filter: ScanFilter,
    },
    Scan {
        root_id: String,
        filter: ScanFilter,
    },
    GenerateThumbnails {
        root_id: String,
    },
    Pause {
        job_id: String,
    },
    Resume {
        job_id: String,
    },
    Retry {
        job_id: String,
    },
    Cancel {
        job_id: String,
    },
    JobDetails {
        job_id: String,
    },
    Folders {
        root_id: String,
    },
    OpenLibraryFolder {
        root_id: String,
    },
    Tags {},
    Relink {
        root_id: String,
        selection_id: String,
    },
    UpdateMode {
        root_id: String,
        mode: RootMode,
    },
    Query {
        query: AssetQuery,
        cursor: Option<String>,
        limit: u32,
    },
    Detail {
        asset_id: String,
    },
    Neighbors {
        query: AssetQuery,
        asset_id: String,
    },
    Seek {
        query: AssetQuery,
        year: String,
        limit: u32,
    },
    SeekDate {
        query: AssetQuery,
        period: String,
        limit: u32,
    },
    DateBuckets {
        query: AssetQuery,
    },
    FreezeSelection {
        query: AssetQuery,
    },
    Annotate {
        selection: AssetSelection,
        patch: AnnotationPatch,
    },
    AddTags {
        selection: AssetSelection,
        tags: Vec<String>,
    },
    MergePeople {
        photos: Vec<MergeFace>,
        name: String,
    },
    TagPerson {
        photos: Vec<ReviewedFace>,
        name: String,
    },
    EditPerson {
        photos: Vec<ReviewedFace>,
        previous: String,
        name: Option<String>,
    },
    Thumbnails {
        keys: Vec<ThumbnailKey>,
        generation: String,
        #[serde(default)]
        #[ts(optional)]
        cache_only: Option<bool>,
    },
    FilterPreview {
        filter: ScanFilter,
        paths: Vec<String>,
    },
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub enum LibraryResponse {
    PeopleCache(PeopleCachePage),
    PeopleCacheHits(Vec<String>),
    PeopleScanSlot(Option<String>),
    PeopleScanWaiting(String),
    PeopleScan(Option<Box<PeopleCheckpoint>>),
    WebServer(WebServerStatus),
    ShareDraft(ShareDraft),
    SharedLink(SharedLink),
    SharedLinks(Vec<SharedLink>),
    SharedPhotos(Vec<SharedPhoto>),
    ShareInbox(Vec<GuestUpload>),
    Playback(PlaybackStatus),
    AviPlayback {
        frames: Option<AviFrames>,
        embedded: bool,
    },
    // Binary IPC response. Never serialize video frames into JSON.
    #[serde(skip)]
    #[ts(skip)]
    AviPixels(Vec<u8>),
    ViewerText(String),
    ViewerPng(String),
    ViewerFullscreen(bool),
    Places(super::places::PlaceSearchReply),
    MetadataExportReview(super::metadata_export::model::MetadataExportReview),
    MetadataExportSaved(super::metadata_export::model::MetadataExportSaved),
    CatalogMetadata(super::catalog_metadata::model::CatalogMetadataReply),
    MapView(super::geography::MapView),
    BackupSync(crate::backup::sync::SyncReply),
    BackupSnapshots(crate::backup::snapshots::SnapshotReply),
    BackupCredentialRef(String),
    BackupCredentialExported(String),
    BackupComparisonPreview(crate::backup::comparison::ComparisonPreview),
    BackupProfiles(Vec<crate::backup::comparison::SyncProfile>),
    BackupProfile(crate::backup::comparison::SyncProfile),
    BackupComparisonLatest(Option<crate::backup::comparison::ComparisonRun>),
    BackupComparisonHistory(Vec<crate::backup::comparison::ComparisonRun>),
    BackupComparison(crate::backup::comparison::ComparisonRun),
    BackupComparisonPage(crate::backup::comparison::ComparisonPage),
    InspectionIssues(crate::inspection::model::InspectionIssuePage),
    InspectionKeeperLatest(Option<Box<crate::inspection::KeeperReview>>),
    InspectionKeeperReview(crate::inspection::KeeperReview),
    InspectionJob(Box<crate::inspection::model::InspectionJob>),
    InspectionJobs(Vec<crate::inspection::model::InspectionJob>),
    InspectionFindings(crate::inspection::model::FindingPage),
    InspectionGroups(crate::inspection::model::DuplicatePage),
    InspectionReport(Option<Box<crate::inspection::model::InspectionReport>>),
    InspectionFolders(crate::inspection::model::FolderPage),
    OrganizationImportDestination(ImportDestinationPreference),
    OrganizationOriginalHistory(crate::operations::original_jobs::OriginalOperationHistory),
    OrganizationCopyCapabilities(crate::operations::CopyWorkflowCapabilities),
    OrganizationImportComparisonJob(Box<crate::operations::ImportComparisonJob>),
    OrganizationImportPlan(Box<crate::operations::ImportPlan>),
    OrganizationImportCopyReceipt(Option<Box<crate::operations::ImportCopyReceipt>>),
    OrganizationImportOutputIndex(Box<crate::operations::ImportOutputIndex>),
    OrganizationImportSkipApproval(crate::operations::ImportSkipApproval),
    OrganizationImportSession(Box<crate::operations::ImportSession>),
    OrganizationImportHistory(Box<crate::operations::ImportHistory>),
    OrganizationImportSavedPlans(Vec<crate::operations::ImportPlanSummary>),
    OrganizationCopyEffectMatch(crate::operations::CopyEffectMatch),
    OrganizationCopyReview(Box<crate::operations::CopyActionReview>),
    OrganizationCopyPreparationReopened(Box<crate::operations::CopyPreparationReopened>),
    OrganizationCopyApproval(crate::operations::CopyActionApproval),
    OrganizationCopyJob(crate::operations::CopyWorkflowJob),
    OrganizationCopyIo(crate::operations::CopyIoStatus),
    OrganizationCopyInspection(crate::operations::CopyInspection),
    OrganizationCopyRecoveryInspection(crate::operations::CopyRecoveryInspection),
    OrganizationCopyContinuationReview(Box<crate::operations::CopyContinuationReview>),
    OrganizationTemplates(Vec<crate::operations::SavedTemplate>),
    OrganizationTemplate(crate::operations::SavedTemplate),
    OrganizationPlans(crate::operations::OrganizationPlanPage),
    OrganizationPlan(Box<crate::operations::OrganizationPlanDetail>),
    OrganizationPlanExport(crate::operations::PlanExport),
    OrganizationPlanExportSaved(crate::operations::PlanExportSaved),
    OrganizationBundleInventory(crate::operations::BundleInventory),
    OrganizationBundleConfirmation(crate::operations::BundleConfirmation),
    OrganizationBundleReviews(Vec<crate::operations::BundleConfirmation>),
    OrganizationCopyManifest(crate::operations::CopyManifest),
    OrganizationCopyAssessment(crate::operations::CopyAssessment),
    OrganizationDestination(crate::organization::OrganizationDestinationReview),
    OrganizationCompanions(crate::organization::OrganizationCompanionReview),
    OrganizationPreview(crate::organization::OrganizationPreview),
    OrganizationProtectionStatus(OrganizationProtectionStatus),
    OrganizationLibraryPreview(crate::organization::LibraryOrganizationPreview),
    OrganizationTemplateExamples(crate::organization::OrganizationExamplePreview),
    Changes(LibraryChangePage),
    Directory(DirectoryPage),
    MaintenancePreview(MaintenancePreview),
    MaintenanceDone(MaintenanceResult),
    Status(LibraryStatus),
    Job(ScanJob),
    Page(PackedAssetPage),
    Detail(Box<AssetDetail>),
    Neighbors(Box<AssetNeighbors>),
    Buckets(Vec<DateBucket>),
    Selection(SelectionToken),
    Updated(u32),
    Thumbnails(Vec<ThumbnailResult>),
    FilterPreview(Vec<String>),
    JobDetails(JobDetail),
    Folders(Vec<FolderEntry>),
    Tags(Vec<String>),
    Done,
}

pub const LIBRARY_COMMAND: &str = "library_request";

#[cfg(test)]
mod page_transport_tests {
    use super::*;
    #[test]
    fn packed_page_matches_shared_wire_v1_fixture_without_losing_fields() {
        let golden: serde_json::Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/catalog-page-v1.json"
        ))
        .unwrap();
        let page: AssetPage = serde_json::from_value(golden["page"].clone()).unwrap();
        assert_eq!(
            serde_json::to_value(PackedAssetPage::from(page)).unwrap(),
            golden["packed"]
        );
    }
}

#[cfg(test)]
mod cache_request_tests {
    use super::*;
    #[test]
    fn legacy_thumbnail_requests_default_to_work_and_cache_mode_is_typed() {
        let legacy = serde_json::json!({"kind":"thumbnails", "keys":[], "generation":"1"});
        assert!(matches!(
            serde_json::from_value::<LibraryRequest>(legacy.clone()).unwrap(),
            LibraryRequest::Thumbnails {
                cache_only: None,
                ..
            }
        ));
        let mut cached = legacy;
        cached["cache_only"] = serde_json::json!(true);
        assert!(matches!(
            serde_json::from_value::<LibraryRequest>(cached.clone()).unwrap(),
            LibraryRequest::Thumbnails {
                cache_only: Some(true),
                ..
            }
        ));
        cached["cache_only"] = serde_json::json!("true");
        assert!(serde_json::from_value::<LibraryRequest>(cached).is_err());
    }
}
