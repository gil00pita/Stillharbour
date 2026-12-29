use super::super::model::{AssetQuery, AssetSelection};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AssetNotes {
    pub asset_id: String,
    pub version: u32,
    pub caption: String,
    pub rejected: bool,
    pub observed_keywords: Vec<String>,
    pub keywords_available: bool,
    pub keywords_truncated: bool,
}
#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CollectionKind {
    Album,
    Search,
}
impl CollectionKind {
    pub(super) fn text(self) -> &'static str {
        match self {
            Self::Album => "album",
            Self::Search => "search",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CatalogCollection {
    pub id: String,
    pub version: u32,
    pub kind: CollectionKind,
    pub name: String,
    pub query: Option<AssetQuery>,
    pub archived: bool,
    pub member_count: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CollectionMembership {
    pub collection: CatalogCollection,
    pub changed: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TagCategory {
    pub id: String,
    pub version: u32,
    pub label: String,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TagUsage {
    pub label: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TagEditReview {
    pub id: String,
    pub digest: String,
    pub revision: String,
    pub from: String,
    pub to: Option<String>,
    pub affected_count: u32,
    pub merges: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TagHistoryEntry {
    pub id: String,
    pub affected_count: u32,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum RotationDirection {
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, TS, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum MetadataIssue {
    Location,
    Capture,
    Camera,
    Tags,
    Creator,
    Copyright,
    Invalid,
    Unknown,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PhotoCorrections {
    pub captured_at: Option<String>,
    pub camera: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub creator: Option<String>,
    pub copyright: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PhotoTagChange {
    pub expected: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum PhotoAlbumChange {
    Create {
        name: String,
    },
    Membership {
        id: String,
        expected_version: u32,
        remove: bool,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct CorrectionDetail {
    pub version: u32,
    pub values: PhotoCorrections,
    pub issues: Vec<MetadataIssue>,
    pub album_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CatalogMetadataRequest {
    SaveCorrections {
        asset_id: String,
        expected_revision: String,
        expected_version: u32,
        values: PhotoCorrections,
        tags: Option<PhotoTagChange>,
        album: Option<PhotoAlbumChange>,
    },
    RotatePhoto {
        asset_id: String,
        expected_revision: String,
        expected_version: u32,
        direction: RotationDirection,
    },
    Albums {
        search: String,
        offset: u32,
    },
    CreateAlbum {
        name: String,
        asset_ids: Vec<String>,
    },
    ExportHistory {},
    TagEditPreview {
        from: String,
        to: Option<String>,
    },
    TagEditApply {
        id: String,
        digest: String,
    },
    TagHistory {},
    TagUndo {
        id: String,
        expected_revision: String,
    },
    ImportKeywords {
        asset_id: String,
        expected_revision: String,
        restore_removed: bool,
    },
    Notes {
        asset_id: String,
    },
    SaveNotes {
        asset_id: String,
        expected_version: u32,
        caption: String,
        rejected: bool,
    },
    Collections {},
    CreateCollection {
        collection_kind: CollectionKind,
        name: String,
        query: Option<AssetQuery>,
    },
    UpdateCollection {
        id: String,
        expected_version: u32,
        name: String,
        query: Option<AssetQuery>,
    },
    ArchiveCollection {
        id: String,
        expected_version: u32,
        archived: bool,
    },
    CollectionMembers {
        id: String,
        expected_version: u32,
        expected_count: u32,
        selection: AssetSelection,
        remove: bool,
    },
    TagUsage {},
    TagCategories {},
    SaveTagCategory {
        id: Option<String>,
        expected_version: Option<u32>,
        label: String,
        parent_id: Option<String>,
    },
}

#[derive(Debug, Serialize, Deserialize, TS)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub enum CatalogMetadataReply {
    Corrections(CorrectionDetail),
    Rotation(super::super::model::PhotoRotation),
    Albums(AlbumPage),
    ExportHistory(Vec<super::super::metadata_export::model::MetadataExportRecord>),
    TagEditReview(TagEditReview),
    TagHistory(Vec<TagHistoryEntry>),
    TagHistoryEntry(TagHistoryEntry),
    Notes(AssetNotes),
    Collections(Vec<CatalogCollection>),
    Collection(CatalogCollection),
    Membership(CollectionMembership),
    TagUsage(Vec<TagUsage>),
    TagCategories(Vec<TagCategory>),
    TagCategory(TagCategory),
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AlbumSummary {
    pub id: String,
    pub name: String,
    pub from_tags: bool,
    pub version: u32,
    pub photo_count: u32,
    pub query: AssetQuery,
    pub covers: Vec<super::super::model::AssetSummary>,
}
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AlbumPage {
    pub items: Vec<AlbumSummary>,
    pub total: u32,
    pub next_offset: Option<u32>,
}
