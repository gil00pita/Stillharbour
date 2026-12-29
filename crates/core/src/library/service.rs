use super::{
    filters::{CompiledFilter, invalid},
    model::*,
    native,
    scan::ScanContext,
    store, workers,
};
use crate::performance::{self, Endpoint, Metric, Span};
use crate::{
    catalog::Catalog,
    domain::{AppError, ErrorCode, Result},
    filesystem::{self, FileIdentity},
    jobs::{
        JobScheduler,
        resources::{Class, ResourceScheduler, Work},
    },
};
use std::{
    collections::VecDeque,
    fs::{self},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        Arc, Condvar, Mutex, RwLock,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

#[path = "app_reset.rs"]
mod app_reset;
#[path = "catalog_quiescence.rs"]
mod catalog_quiescence;
#[path = "original.rs"]
pub mod original;
#[path = "playback.rs"]
pub mod playback;
#[path = "playback_copy.rs"]
mod playback_copy;
#[path = "rendition_jobs.rs"]
mod rendition_jobs;
pub use catalog_quiescence::CatalogRestoreLease;

#[cfg(not(feature = "ffmpeg-probe"))]
pub const THUMBNAIL_POLICY: &str = "p2-v11-hdr-poster";
#[cfg(feature = "ffmpeg-probe")]
pub const THUMBNAIL_POLICY: &str = "p2-v9-cr2-ffmpeg-fixture-preview";
const CACHE_POLICIES: &[&str] = &[
    THUMBNAIL_POLICY,
    "p2-v10-mp4-keyframe-preview",
    "p2-v8-cr2-embedded-preview",
    #[cfg(feature = "ffmpeg-probe")]
    "p2-v7-ffmpeg-fixture-preview",
    #[cfg(feature = "ffmpeg-probe")]
    "p2-v6-ffmpeg-fixture-preview",
    #[cfg(feature = "ffmpeg-probe")]
    "p2-v5-ffmpeg-fixture-preview",
    "p2-v4-video-icc-srgb8-preview",
    "p2-v3-tall-jpeg-srgb8-preview",
    "p2-v2-bounded-pyramid-srgb8-preview",
    "p2-v1-file-backed-progressive-srgb8-preview",
    "m5-v2-oriented-native-srgb8-preview",
    "m1-v1-oriented-assumed-srgb-no-icc",
];
pub(super) const MAX_CACHE_CANDIDATES: usize =
    64 * crate::rendition::EDGES.len() * CACHE_POLICIES.len();

struct PreviewTier {
    edge: u32,
    hashes: Vec<String>,
}

impl PreviewTier {
    fn new(key: &ThumbnailKey, edge: u32) -> Self {
        Self {
            edge,
            hashes: CACHE_POLICIES
                .iter()
                .map(|policy| cache_hash(key, edge, policy))
                .collect(),
        }
    }
}

fn cache_hash(key: &ThumbnailKey, edge: u32, policy: &str) -> String {
    blake3::hash(format!("{policy}:{}:{}:{edge}", key.asset_id, key.revision).as_bytes())
        .to_hex()
        .to_string()
}

#[derive(Clone)]
pub struct LibraryOptions {
    pub data_directory: PathBuf,
    pub workers: workers::WorkerPaths,
}
struct ActiveScan {
    initial_preview: Option<super::activity::ActivityTicket>,
    paused: Arc<super::job_control::PauseControl>,
    id: String,
    root_id: String,
    cancel: Arc<AtomicBool>,
}
struct ThumbnailWork {
    queued: Option<std::time::Instant>,
    key: ThumbnailKey,
    cancel: Arc<AtomicBool>,
}
struct Queue {
    pending: VecDeque<ThumbnailWork>,
    generation: u64,
    inflight: Vec<ThumbnailKey>,
    cancel: Arc<AtomicBool>,
    closed: bool,
}
struct ThumbnailQueue {
    state: Mutex<Queue>,
    changed: Condvar,
}
struct MaintenancePlan {
    preview: MaintenancePreview,
    revision: String,
    created: Instant,
}
struct MaintenanceGuard<'a> {
    pending: &'a AtomicBool,
    active: &'a AtomicBool,
}
impl Drop for MaintenanceGuard<'_> {
    fn drop(&mut self) {
        self.active.store(false, Ordering::Release);
        self.pending.store(false, Ordering::Release);
    }
}

pub struct Library {
    pub(super) snapshots: Arc<super::snapshots::SnapshotWorkflow>,
    #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
    pub(crate) sync_workflow: Arc<crate::executor::sync_workflow::SyncWorkflow>,
    pub(super) comparisons: super::backup_compare::CompareJobs,
    pub(super) inspections: Arc<super::inspection_jobs::InspectionJobs>,
    monitor: Mutex<Option<super::monitor::Monitor>>,
    cache_cleanup: super::cache_cleanup::CacheCleanup,
    cache_gate: RwLock<()>,
    maintenance: AtomicBool,
    maintenance_pending: AtomicBool,
    maintenance_plan: Mutex<Option<MaintenancePlan>>,
    pub(crate) catalog: Arc<Catalog>,
    pub(super) options: LibraryOptions,
    pub(super) destination_gate: Mutex<()>,
    pub(super) metadata_export_session: String,
    pub(super) metadata_export_cancel: AtomicBool,
    #[cfg(any(test, feature = "copy-workflow"))]
    pub(super) copy_workflow: Arc<crate::executor::CopyWorkflow>,
    active: Mutex<Vec<ActiveScan>>,
    pub(super) activities: Arc<super::activity::ActivityQueue>,
    thumbnail_jobs: Mutex<Vec<rendition_jobs::ThumbnailJob>>,
    thumbnail_job_gate: JobScheduler,
    scan_gate: JobScheduler,
    pub(super) resources: ResourceScheduler,
    original_gate: JobScheduler,
    playback_gate: JobScheduler,
    motion_index: Mutex<Option<(String, String, crate::media::MotionIndex)>>,
    #[cfg(feature = "ffmpeg-probe")]
    playback_copy: Mutex<Option<playback_copy::SessionCopy>>,
    original_cancel: Mutex<Option<Arc<AtomicBool>>>,
    #[cfg(feature = "fixture-probes")]
    pub(super) initial_previews_hold: AtomicBool,
    thumbnails: Arc<ThumbnailQueue>,
    recovery: Mutex<VecDeque<String>>,
}
// realpath preserves caller spelling on case-insensitive APFS. Compare
// ancestor objects as well as path components to reject nested case aliases.
fn ancestor_identity_matches(path: &Path, expected: &FileIdentity) -> bool {
    path.ancestors().any(|ancestor| {
        native::open_root(ancestor, None)
            .and_then(|file| filesystem::identity(&file))
            .is_ok_and(|actual| actual.volume == expected.volume && actual.file == expected.file)
    })
}
fn same_key(a: &ThumbnailKey, b: &ThumbnailKey) -> bool {
    a.asset_id == b.asset_id && a.revision == b.revision && a.edge == b.edge
}
fn lock_error() -> AppError {
    AppError::new(ErrorCode::WorkerFailed, "Library job state is unavailable.")
}

// Regenerable, application-owned preview output only. This must never become
// an original-file publication fallback or bypass the operation executor.
fn publish_cache_noreplace(staged: &Path, destination: &Path) -> Result<()> {
    #[cfg(windows)]
    {
        fs::hard_link(staged, destination).map_err(|error| {
            let code = if error.kind() == std::io::ErrorKind::AlreadyExists {
                ErrorCode::Conflict
            } else {
                ErrorCode::Io
            };
            AppError::new(
                code,
                "The preview cache could not publish without replacement.",
            )
            .caused_by(error)
        })
    }
    #[cfg(not(windows))]
    filesystem::publish_noreplace(staged, destination)
}

impl Library {
    pub(super) fn reserve_inventory(&self, volume: u64) -> Result<crate::jobs::resources::Lease> {
        self.resources.acquire(
            volume,
            Class::Interactive,
            Work::Metadata,
            &AtomicBool::new(false),
        )
    }
    pub(super) fn scan_idle(&self) -> bool {
        self.active.lock().is_ok_and(|active| active.is_empty())
            && self
                .activities
                .snapshot()
                .is_ok_and(|queue| queue.is_empty())
    }
    pub fn reserve_people_scan(
        &self,
    ) -> Result<(super::activity::ActivityTicket, crate::jobs::JobPermit)> {
        let permit = self.scan_gate.try_start()?;
        self.ensure_work_admission()?;
        let id = format!("faces:{}", uuid::Uuid::new_v4());
        Ok((self.activities.reserve(id, true)?, permit))
    }

    pub fn activity_control(&self, id: String, action: ActivityAction) -> Result<()> {
        if matches!(action, ActivityAction::Pause | ActivityAction::Resume)
            && !id.starts_with("faces:")
            && !self.inspections.contains(&id)?
        {
            return self.set_paused(id, action == ActivityAction::Pause);
        }
        self.activities.control(&id, action)
    }

    pub fn start_monitoring(self: &Arc<Self>) -> Result<()> {
        let mut state = self.monitor.lock().map_err(|_| lock_error())?;
        if state.is_none() {
            *state = Some(super::monitor::start(
                Arc::downgrade(self),
                self.options.data_directory.clone(),
            )?);
        }
        Ok(())
    }
    pub fn changes(&self, before: Option<String>, limit: u32) -> Result<LibraryChangePage> {
        super::changes::page(&self.catalog, before, limit)
    }

    pub fn browse_directory(
        &self,
        root_id: String,
        directory_id: Option<String>,
        name: String,
        cursor: Option<String>,
        limit: u32,
    ) -> Result<DirectoryPage> {
        super::directory::browse(&self.catalog, root_id, directory_id, name, cursor, limit)
    }
    pub fn root_exists(&self, id: String) -> Result<bool> {
        store::root_exists(&self.catalog, id)
    }

    /// Keep the validated directory chain open through the native file-manager
    /// handoff. Only the catalog's native path may reach the platform adapter.
    pub fn open_library_folder(
        &self,
        root_id: String,
        open: impl FnOnce(&Path) -> Result<()>,
    ) -> Result<()> {
        self.ensure_work_admission()?;
        let root = store::root(&self.catalog, root_id)?;
        let chain = filesystem::DirectoryChain::open(&root.path).map_err(|error| {
            AppError::new(
                error.code,
                "Couldn’t reach this library folder. Check the drive and folder permissions, or use Change location.",
            )
            .caused_by(error.message)
        })?;
        let identity = chain.identity();
        if identity.volume != root.identity.volume
            || identity.file != root.identity.file
            || native::volume_token(chain.leaf())? != root.volume
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The folder or drive has changed. Use Change location to reconnect this library.",
            ));
        }
        open(&root.path)
    }
    pub fn prepare_maintenance(&self, target: MaintenanceTarget) -> Result<MaintenancePreview> {
        let (_maintenance, _scan) = self.maintenance_context(&target)?;
        let (preview, revision) = store::maintenance_preview(&self.catalog, target)?;
        *self.maintenance_plan.lock().map_err(|_| lock_error())? = Some(MaintenancePlan {
            preview: preview.clone(),
            revision,
            created: Instant::now(),
        });
        Ok(preview)
    }
    pub(crate) fn ensure_work_admission(&self) -> Result<()> {
        if self.maintenance_pending.load(Ordering::Acquire) {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Library maintenance is running.",
            ));
        }
        Ok(())
    }
    fn begin_maintenance(&self) -> Result<MaintenanceGuard<'_>> {
        if self.maintenance_pending.swap(true, Ordering::AcqRel) {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Library maintenance is already running.",
            ));
        }
        Ok(MaintenanceGuard {
            pending: &self.maintenance_pending,
            active: &self.maintenance,
        })
    }
    fn maintenance_context(
        &self,
        target: &MaintenanceTarget,
    ) -> Result<(MaintenanceGuard<'_>, crate::jobs::JobPermit)> {
        let deadline = Instant::now() + Duration::from_secs(30);
        if matches!(target, MaintenanceTarget::Library { .. }) {
            let guard = self.begin_maintenance()?;
            let permit = self.maintenance_admission(target, deadline)?;
            self.maintenance.store(true, Ordering::Release);
            Ok((guard, permit))
        } else {
            // Cache-only review must reject active jobs without disturbing them.
            let permit = self.maintenance_admission(target, deadline)?;
            let guard = self.begin_maintenance()?;
            self.maintenance.store(true, Ordering::Release);
            Ok((guard, permit))
        }
    }
    fn stop_library_jobs(&self, root_id: &str) -> Result<()> {
        self.snapshots.cancel_root(root_id)?;
        #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
        self.sync_workflow.cancel_root(root_id)?;
        #[cfg(any(test, feature = "copy-workflow"))]
        self.copy_workflow.cancel_root(root_id)?;
        if let Some(active) = self
            .active
            .lock()
            .map_err(|_| lock_error())?
            .iter()
            .find(|a| a.root_id == root_id)
            && !active.cancel.swap(true, Ordering::Relaxed)
        {
            store::cancel_requested(&self.catalog, active.id.clone())?;
        }
        let jobs = self.thumbnail_jobs.lock().map_err(|_| lock_error())?;
        for job in jobs.iter().filter(|job| job.root_id == root_id) {
            if !job.cancel.swap(true, Ordering::Relaxed) {
                store::cancel_requested(&self.catalog, job.id.clone())?;
            }
        }
        store::stop_initial_preparation(
            &self.catalog,
            root_id.into(),
            "canceled".into(),
            "Stopped for library removal. Resume previews if removal is canceled.".into(),
        )?;
        Ok(())
    }
    fn maintenance_admission(
        &self,
        target: &MaintenanceTarget,
        deadline: Instant,
    ) -> Result<crate::jobs::JobPermit> {
        let removing = match target {
            MaintenanceTarget::Library { root_id } => {
                uuid::Uuid::parse_str(root_id).map_err(|_| invalid("Invalid library identity."))?;
                self.validate_root_id(root_id.clone())?;
                if self.backup_comparison_latest()?.is_some_and(|run| {
                    run.state == crate::backup::comparison::ComparisonState::Comparing
                        && run.source_root_id == *root_id
                }) {
                    return Err(AppError::new(
                        ErrorCode::Busy,
                        "Cancel the active Backup & Sync comparison before removing its source library.",
                    ));
                }
                if self.inspections.root_busy(&self.catalog, root_id)? {
                    return Err(AppError::new(
                        ErrorCode::Busy,
                        "An inspection is active in this library. Cancel it before removing the library.",
                    ));
                }
                super::original_jobs::require_reconciled_root(&self.catalog, root_id.clone())?;
                Some(root_id.as_str())
            }
            MaintenanceTarget::PreviewCache => None,
        };
        let permit = loop {
            if let Some(root_id) = removing {
                self.stop_library_jobs(root_id)?;
                if self.snapshots.root_busy(root_id)? {
                    if Instant::now() >= deadline {
                        return Err(AppError::new(
                            ErrorCode::Busy,
                            "Snapshot work is still stopping. The library is retained; try removal after it stops.",
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(20));
                    continue;
                }
                #[cfg(any(test, feature = "copy-workflow"))]
                if self.copy_workflow.has_active_root(root_id)? {
                    if Instant::now() >= deadline {
                        return Err(AppError::new(
                            ErrorCode::Busy,
                            "Organization work is still stopping. The library is retained; try removal again.",
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(20));
                    continue;
                }
                #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
                if self.sync_workflow.has_active_root(root_id)? {
                    if Instant::now() >= deadline {
                        return Err(AppError::new(
                            ErrorCode::Busy,
                            "Readable-copy work is still stopping. The library is retained; try removal after it stops.",
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(20));
                    continue;
                }
            }
            match self.scan_gate.try_start_exclusive() {
                Ok(permit) => break permit,
                Err(error) if error.code == ErrorCode::Busy && removing.is_some() => {
                    if self
                        .active
                        .lock()
                        .map_err(|_| lock_error())?
                        .iter()
                        .any(|scan| Some(scan.root_id.as_str()) != removing)
                    {
                        return Err(AppError::new(
                            ErrorCode::Busy,
                            "Another library is scanning. Its jobs were not stopped. Try removal after it finishes.",
                        ));
                    }
                    if Instant::now() >= deadline {
                        return Err(AppError::new(
                            ErrorCode::Busy,
                            "Jobs are still stopping. The library is retained; try removal again.",
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                Err(error) => {
                    return Err(AppError::new(
                        ErrorCode::Busy,
                        "Finish or cancel the active scan in Activity, then review this action again.",
                    )
                    .caused_by(error));
                }
            }
        };
        loop {
            let jobs = self.thumbnail_jobs.lock().map_err(|_| lock_error())?;
            if jobs.is_empty() {
                return Ok(permit);
            }
            if removing.is_none()
                || jobs
                    .iter()
                    .any(|job| Some(job.root_id.as_str()) != removing)
            {
                return Err(AppError::new(
                    ErrorCode::Busy,
                    "Another thumbnail job is active. Its library is retained; try this action after it finishes.",
                ));
            }
            drop(jobs);
            if Instant::now() >= deadline {
                return Err(AppError::new(
                    ErrorCode::Busy,
                    "Jobs are still stopping. The library is retained; try removal again.",
                ));
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    pub fn apply_maintenance(&self, id: String) -> Result<MaintenanceResult> {
        let target = {
            let stored = self.maintenance_plan.lock().map_err(|_| lock_error())?;
            let plan = stored
                .as_ref()
                .filter(|p| p.preview.id == id && p.created.elapsed() < Duration::from_secs(300))
                .ok_or_else(|| invalid("Review this action again before confirming."))?;
            plan.preview.target.clone()
        };
        let (_maintenance, _scan) = self.maintenance_context(&target)?;
        let plan = {
            let mut stored = self.maintenance_plan.lock().map_err(|_| lock_error())?;
            if !stored.as_ref().is_some_and(|p| {
                p.preview.id == id && p.created.elapsed() < Duration::from_secs(300)
            }) {
                return Err(invalid("Review this action again before confirming."));
            }
            stored.take().ok_or_else(|| invalid("Missing review."))?
        };
        if store::revision(&self.catalog)? != plan.revision {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The catalog changed. Review this action again.",
            ));
        }
        {
            let mut queue = self.thumbnails.state.lock().map_err(|_| lock_error())?;
            queue.cancel.store(true, Ordering::Relaxed);
            queue.pending.clear();
        }
        let _cache = self.cache_gate.write().map_err(|_| lock_error())?;
        let root = match plan.preview.target {
            MaintenanceTarget::Library { root_id } => Some(root_id),
            MaintenanceTarget::PreviewCache => None,
        };
        let result = (|| {
            let mut after = String::new();
            loop {
                let keys = store::cache_keys(&self.catalog, root.clone(), after.clone())?;
                if keys.is_empty() {
                    break;
                }
                for key in &keys {
                    self.cache_cleanup.remove(key)?;
                }
                after = keys
                    .last()
                    .cloned()
                    .ok_or_else(|| invalid("Missing cache cursor."))?;
            }
            self.cache_cleanup.sync()?;
            let result = store::finish_maintenance(&self.catalog, root.clone(), plan.revision)?;
            if let Some(id) = root {
                self.recovery
                    .lock()
                    .map_err(|_| lock_error())?
                    .retain(|value| value != &id);
            }
            Ok(result)
        })();
        self.thumbnails
            .state
            .lock()
            .map_err(|_| lock_error())?
            .cancel = Arc::new(AtomicBool::new(false));
        result
    }

    pub fn seek_index(&self, query: AssetQuery, index: u32, limit: u32) -> Result<AssetPage> {
        store::seek_index(&self.catalog, query, index, limit)
    }

    pub fn seek_asset(
        &self,
        query: AssetQuery,
        id: String,
        position: AssetSeekPosition,
        limit: u32,
    ) -> Result<AssetPage> {
        store::seek_asset(&self.catalog, query, id, position, limit)
    }

    pub fn validate_root_id(&self, id: String) -> Result<()> {
        store::root(&self.catalog, id)?;
        Ok(())
    }

    pub fn new(catalog: Arc<Catalog>, mut options: LibraryOptions) -> Result<Arc<Self>> {
        options.data_directory = options.data_directory.canonicalize()?;
        // Older catalogs could register a parent of the app directory. Refuse
        // to run cache, worker or recovery utilities inside such a library.
        let data = filesystem::DirectoryChain::open(&options.data_directory)?;
        if store::roots(&catalog)?.iter().any(|root| {
            options.data_directory.starts_with(&root.path)
                || root.path.starts_with(&options.data_directory)
                || data.identities().iter().any(|ancestor| {
                    ancestor.volume == root.identity.volume && ancestor.file == root.identity.file
                })
        }) {
            return Err(invalid(
                "A library overlaps Stillharbour's application data. Resolve the overlap before running library utilities.",
            ));
        }
        drop(data);
        fs::create_dir_all(options.data_directory.join("thumbnails"))?;
        fs::create_dir_all(&options.workers.working_directory)?;
        let recovery = store::recover_jobs(&catalog)?;
        super::original_jobs::recover(&catalog)?;
        super::operation_jobs::recover(&catalog)?;
        super::inspection_store::recover(&catalog)?;
        let library = Arc::new(Self {
            #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
            sync_workflow: Arc::new(crate::executor::sync_workflow::SyncWorkflow::new(
                catalog.clone(),
                options.data_directory.clone(),
            )?),
            snapshots: Arc::new(super::snapshots::SnapshotWorkflow::new(
                catalog.clone(),
                options.data_directory.clone(),
            )?),
            comparisons: super::backup_compare::CompareJobs::default(),
            inspections: Arc::new(super::inspection_jobs::InspectionJobs::default()),
            #[cfg(any(test, feature = "copy-workflow"))]
            copy_workflow: crate::executor::CopyWorkflow::new(
                catalog.clone(),
                options.data_directory.clone(),
            )?,
            monitor: Mutex::new(None),
            cache_cleanup: super::cache_cleanup::CacheCleanup::open(&options.data_directory)?,
            cache_gate: RwLock::new(()),
            maintenance: AtomicBool::new(false),
            maintenance_pending: AtomicBool::new(false),
            maintenance_plan: Mutex::new(None),
            catalog,
            options,
            destination_gate: Mutex::new(()),
            metadata_export_session: uuid::Uuid::new_v4().to_string(),
            metadata_export_cancel: AtomicBool::new(false),
            active: Mutex::new(Vec::new()),
            activities: Arc::default(),
            thumbnail_jobs: Mutex::new(Vec::new()),
            thumbnail_job_gate: JobScheduler::new(1)?,
            scan_gate: JobScheduler::new(8)?,
            resources: ResourceScheduler::default(),
            original_gate: JobScheduler::new(1)?,
            playback_gate: JobScheduler::new(4)?,
            motion_index: Mutex::new(None),
            #[cfg(feature = "ffmpeg-probe")]
            playback_copy: Mutex::new(None),
            original_cancel: Mutex::new(None),
            #[cfg(feature = "fixture-probes")]
            initial_previews_hold: AtomicBool::new(false),
            thumbnails: Arc::new(ThumbnailQueue {
                state: Mutex::new(Queue {
                    pending: VecDeque::new(),
                    generation: 0,
                    inflight: Vec::new(),
                    cancel: Arc::new(AtomicBool::new(false)),
                    closed: false,
                }),
                changed: Condvar::new(),
            }),
            recovery: Mutex::new(recovery.into()),
        });
        for index in 0..2 {
            let owner = Arc::downgrade(&library);
            let queue = library.thumbnails.clone();
            std::thread::Builder::new()
                .name(format!("thumbnail-{index}"))
                .spawn(move || {
                    let runtime = match tokio::runtime::Builder::new_current_thread()
                        .enable_all()
                        .build()
                    {
                        Ok(r) => r,
                        Err(_) => return,
                    };
                    loop {
                        let task = {
                            let mut state = match queue.state.lock() {
                                Ok(s) => s,
                                Err(_) => return,
                            };
                            while state.pending.is_empty() && !state.closed {
                                state =
                                    match queue.changed.wait_timeout(state, Duration::from_secs(1))
                                    {
                                        Ok((s, _)) => s,
                                        Err(_) => return,
                                    };
                                if owner.strong_count() == 0 {
                                    return;
                                }
                            }
                            if state.closed {
                                return;
                            }
                            let task = state.pending.pop_front();
                            if let Some(task) = &task {
                                state.inflight.push(task.key.clone());
                            }
                            task
                        };
                        if let (Some(task), Some(library)) = (task, owner.upgrade()) {
                            performance::since(
                                Metric::ThumbnailQueueWait,
                                Endpoint::Worker,
                                task.queued,
                                0,
                            );
                            let result = library.build_thumbnail(
                                &task.key,
                                &runtime,
                                task.cancel.clone(),
                                Class::Interactive,
                            );
                            if let Err(error) = result
                                && !task.cancel.load(Ordering::Relaxed)
                            {
                                let _ = store::preview_state_for_edge(
                                    &library.catalog,
                                    task.key.clone(),
                                    Some(error.message),
                                );
                            }
                            if let Ok(mut state) = queue.state.lock() {
                                state.inflight.retain(|key| !same_key(key, &task.key));
                            }
                        }
                    }
                })?;
        }
        Ok(library)
    }

    pub fn register(
        self: &Arc<Self>,
        path: PathBuf,
        expected: Option<FileIdentity>,
        label: String,
        mode: RootMode,
        filter: ScanFilter,
    ) -> Result<ScanJob> {
        self.register_inner(path, expected.map(|id| (id, None)), label, mode, filter)
    }
    pub fn register_verified(
        self: &Arc<Self>,
        path: PathBuf,
        expected: (FileIdentity, String),
        label: String,
        mode: RootMode,
        filter: ScanFilter,
    ) -> Result<ScanJob> {
        self.register_inner(
            path,
            Some((expected.0, Some(expected.1))),
            label,
            mode,
            filter,
        )
    }
    fn register_inner(
        self: &Arc<Self>,
        path: PathBuf,
        expected: Option<(FileIdentity, Option<String>)>,
        label: String,
        mode: RootMode,
        filter: ScanFilter,
    ) -> Result<ScanJob> {
        let (id, permit) = self.register_location(path, expected, label, mode, filter.clone())?;
        self.start_with_permit(id, filter, permit)
    }

    /// Append a reviewed library in place. No scan or catalog activation is implied.
    pub fn import_library(
        &self,
        source: crate::catalog_restore::activation::library_home::Import,
    ) -> Result<String> {
        source.revalidate()?;
        let (id, _permit) = self.register_location(
            source.photos,
            Some((source.expected.0, Some(source.expected.1))),
            source.label,
            RootMode::Referenced,
            ScanFilter::default(),
        )?;
        Ok(id)
    }

    fn register_location(
        &self,
        path: PathBuf,
        expected: Option<(FileIdentity, Option<String>)>,
        label: String,
        mode: RootMode,
        filter: ScanFilter,
    ) -> Result<(String, crate::jobs::JobPermit)> {
        CompiledFilter::new(filter.clone())?;
        if label.len() > 128 || label.chars().any(char::is_control) {
            return Err(invalid(
                "Folder labels must be at most 128 bytes without control characters.",
            ));
        }
        let root = native::open_root(&path, expected.as_ref().map(|e| &e.0))?;
        let identity = filesystem::identity(&root)?;
        let volume = native::volume_token(&root)?;
        if expected
            .as_ref()
            .and_then(|e| e.1.as_ref())
            .is_some_and(|v| v != &volume)
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The selected volume changed. Choose the folder again before scanning.",
            ));
        }
        let path = path.canonicalize()?;
        let _scope = self.admit_library_location(&path, &identity, &volume)?;
        if path.components().any(|c| {
            c.as_os_str()
                .to_string_lossy()
                .to_ascii_lowercase()
                .ends_with(".photoslibrary")
        }) {
            return Err(invalid(
                "Export originals from Apple Photos before selecting an ordinary folder.",
            ));
        }
        let label = if label.trim().is_empty() {
            path.file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        } else {
            label.trim().to_owned()
        };
        // Admission happens before persistence, so a busy scan cannot leave a
        // partly registered root and an ambiguous Save result.
        let permit = self.scan_gate.try_start()?;
        self.ensure_work_admission()?;
        self.check_overlap(&path, &identity, None)?;
        let id = store::add_root(&self.catalog, path, identity, volume, label, mode, filter)?;
        Ok((id, permit))
    }

    // Keep a read lease through the catalog change. A running utility with
    // write access to this folder, a parent or a child must finish first.
    fn admit_library_location(
        &self,
        path: &Path,
        identity: &FileIdentity,
        volume: &str,
    ) -> Result<(
        std::sync::MutexGuard<'_, ()>,
        crate::jobs::operation_locks::Lease,
    )> {
        use crate::jobs::operation_locks::{Access, Registry, Scope};
        // Catalog and metadata exports check every root under this same gate.
        // Do not let a picked output become a library after that check.
        let destinations = self.destination_gate.try_lock().map_err(|_| {
            AppError::new(
                ErrorCode::Busy,
                "A destination is in use. Try again after it finishes.",
            )
        })?;
        let chain = filesystem::DirectoryChain::open(path)?;
        if chain.identity().volume != identity.volume
            || chain.identity().file != identity.file
            || native::volume_token(chain.leaf())? != volume
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The library folder changed. Choose it again.",
            ));
        }
        if chain.overlaps(&filesystem::DirectoryChain::open(
            &self.options.data_directory,
        )?) {
            return Err(invalid(
                "Choose a library separate from Stillharbour's catalog and cache folders, including their parents.",
            ));
        }
        let lease = Registry::shared().try_acquire(vec![Scope::new(chain, Access::Read)])?;
        Ok((destinations, lease))
    }

    fn check_overlap(
        &self,
        path: &Path,
        identity: &FileIdentity,
        except: Option<&str>,
    ) -> Result<()> {
        let roots = store::roots(&self.catalog)?;
        if except.is_none() && roots.len() >= 32 {
            return Err(invalid(
                "This version supports at most 32 nonoverlapping roots.",
            ));
        }
        for root in roots {
            if except == Some(root.view.id.as_str()) {
                continue;
            }
            if path.starts_with(&root.path)
                || root.path.starts_with(path)
                || (root.identity.volume == identity.volume && root.identity.file == identity.file)
                || ancestor_identity_matches(path, &root.identity)
                || ancestor_identity_matches(&root.path, identity)
            {
                return Err(AppError::new(
                    ErrorCode::Conflict,
                    format!(
                        "This folder overlaps the existing library folder ‘{}’. Use its folder filter instead.",
                        root.view.label
                    ),
                ));
            }
        }
        Ok(())
    }
    pub fn scan(self: &Arc<Self>, id: String, filter: ScanFilter) -> Result<ScanJob> {
        CompiledFilter::new(filter.clone())?;
        let permit = self.scan_gate.try_start()?;
        self.ensure_work_admission()?;
        self.start_with_permit(id, filter, permit)
    }
    fn start_with_permit(
        self: &Arc<Self>,
        id: String,
        filter: ScanFilter,
        permit: crate::jobs::JobPermit,
    ) -> Result<ScanJob> {
        self.admit_scan(id, filter, permit, None)?
            .ok_or_else(lock_error)
    }

    pub(super) fn check_for_changes(
        self: &Arc<Self>,
        id: String,
        stop: &AtomicBool,
    ) -> Result<Option<ScanJob>> {
        let permit = self.scan_gate.try_start()?;
        self.ensure_work_admission()?;
        // An idle comparison never jumps ahead of requested work. Register a
        // turn so work submitted mid-comparison waits without rejecting it.
        let comparison = self.activities.reserve("monitor".into(), true)?;
        if comparison.try_turn()? != ActivityState::Running {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Background change check deferred.",
            ));
        }
        let filter = store::root(&self.catalog, id.clone())?.view.filter;
        self.admit_scan(id, filter, permit, Some(stop))
    }

    fn admit_scan(
        self: &Arc<Self>,
        id: String,
        filter: ScanFilter,
        permit: crate::jobs::JobPermit,
        monitor: Option<&AtomicBool>,
    ) -> Result<Option<ScanJob>> {
        let mut root = store::root(&self.catalog, id.clone())?;
        let file = native::open_root(&root.path, Some(&root.identity))?;
        if native::volume_token(&file)? != root.volume {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The selected volume changed. Relink before scanning.",
            ));
        }
        let compiled = CompiledFilter::new(filter.clone())?;
        let scope_chain = filesystem::DirectoryChain::open(&root.path.canonicalize()?)?;
        if scope_chain.identity().volume != root.identity.volume
            || scope_chain.identity().file != root.identity.file
            || native::volume_token(scope_chain.leaf())? != root.volume
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The scan root changed before operation admission.",
            ));
        }
        let scope_lease = crate::jobs::operation_locks::Registry::shared().try_acquire(vec![
            crate::jobs::operation_locks::Scope::new(
                scope_chain,
                crate::jobs::operation_locks::Access::Read,
            ),
        ])?;
        // Keep the read lease while checking durable recovery state and opening
        // the scan job. An active writer cannot slip between these checks.
        super::original_jobs::require_reconciled_root(&self.catalog, root.view.id.clone())?;
        #[cfg(any(unix, windows))]
        let managed_identity =
            filesystem::identity(&native::open_root(&self.options.data_directory, None)?)?;
        let mut incremental_total = None;
        if let Some(stop) = monitor
            && root.view.last_scan.is_some()
        {
            let canceled = permit.cancellation();
            let result = super::scan::filename_inventory::pending_files(
                &self.catalog,
                &root,
                &file,
                &self.options.data_directory,
                &managed_identity,
                &canceled,
                stop,
            );
            if stop.load(Ordering::Relaxed) || canceled.load(Ordering::Relaxed) {
                return Ok(None);
            }
            // A failed comparison proves nothing about absence. Let the normal
            // handle-anchored scan record issues and preserve uncertain scopes.
            match result {
                Ok(None) => return Ok(None),
                Ok(Some(count)) => incremental_total = Some(count),
                Err(_) => {}
            }
        }
        // Publish the durable row and its owner under one lock. Status must not
        // mistake a newly admitted scan for work whose worker has disappeared.
        let mut active = self.active.lock().map_err(|_| lock_error())?;
        if let Some(current) = active.iter().find(|a| a.root_id == id) {
            if store::root(&self.catalog, id)?.view.filter != filter {
                return Err(AppError::new(
                    ErrorCode::Busy,
                    "Finish or cancel this library’s scan before changing its filters.",
                ));
            }
            return store::job(&self.catalog, current.id.clone()).map(Some);
        }
        let monitor_scan = monitor.is_some() && root.view.last_scan.is_some();
        let mut job = if monitor_scan {
            store::begin_scan(&self.catalog, id, filter.clone(), false)?
        } else {
            store::begin_job(&self.catalog, id, filter.clone())?
        };
        root.view.filter = filter;
        let cancel = permit.cancellation();
        let ticket = self.activities.reserve(job.id.clone(), true)?;
        let initial_state = ticket.try_turn()?;
        if initial_state == ActivityState::Queued {
            job.state = "queued".into();
            job.message = "Waiting to scan files".into();
            super::job_control::state(&self.catalog, &job.id, &job.state, &job.message)?;
        }
        let initial_preview = if root.view.last_scan.is_none()
            && let Some(preview) =
                store::initial_preparation_job(&self.catalog, root.view.id.clone())?
            && preview.state == "queued"
        {
            Some(self.activities.reserve(preview.id, false)?)
        } else {
            None
        };
        let paused = Arc::new(super::job_control::PauseControl::new(ticket, initial_state));
        active.push(ActiveScan {
            initial_preview,
            paused: paused.clone(),
            id: job.id.clone(),
            root_id: root.view.id.clone(),
            cancel: cancel.clone(),
        });
        drop(active);
        let owner = self.clone();
        let response = job.clone();
        let job_id = job.id.clone();
        let spawned = std::thread::Builder::new()
            .name("library-scan".into())
            .spawn(move || {
                let _permit = permit;
                let _scope_lease = scope_lease;
                let thumbnail_root = root.view.id.clone();
                let context = ScanContext {
                    catalog: owner.catalog.clone(),
                    root,
                    job,
                    filter: compiled,
                    paths: owner.options.workers.clone(),
                    #[cfg(any(unix, windows))]
                    data_directory: owner.options.data_directory.clone(),
                    #[cfg(any(unix, windows))]
                    data_identity: managed_identity,
                    paused,
                    total_files: incremental_total,
                    incremental: monitor_scan,
                    observed: Vec::new(),
                    processed_files: 0,
                    indexing_started: None,
                    canceled: cancel.clone(),
                    resources: owner.resources.clone(),
                    discovered: 0,
                    indexed: 0,
                    skipped: 0,
                    errors: 0,
                    batch: Vec::with_capacity(32),
                };
                let result =
                    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| context.run()))
                        .unwrap_or_else(|_| {
                            Err(AppError::new(
                                ErrorCode::WorkerFailed,
                                "The scan worker stopped unexpectedly.",
                            ))
                        });
                if let Err(error) = result {
                    let _ = store::finish_job(
                        &owner.catalog,
                        job_id.clone(),
                        "failed".into(),
                        error.message,
                    );
                }
                // Keep the root visible through handoff. Removal can cancel its
                // own scan, or reject an unrelated scan without failing that
                // scan's initial preparation while admission is briefly paused.
                while owner.maintenance_pending.load(Ordering::Acquire)
                    && !cancel.load(Ordering::Relaxed)
                {
                    std::thread::sleep(Duration::from_millis(20));
                }
                // Enqueue only after the scan has published its inventory. A separate
                // bounded worker owns all rendition decoding and its own progress.
                if !cancel.load(Ordering::Relaxed)
                    && store::job(&owner.catalog, job_id.clone())
                        .is_ok_and(|job| matches!(job.state.as_str(), "completed" | "partial"))
                {
                    let scope = if monitor_scan {
                        rendition_jobs::Preparation::Pending
                    } else {
                        rendition_jobs::Preparation::All
                    };
                    let needs_previews = !monitor_scan
                        || !matches!(
                            store::thumbnail_inventory(
                                &owner.catalog,
                                thumbnail_root.clone(),
                                true
                            ),
                            Ok((_, 0))
                        );
                    if needs_previews
                        && let Err(error) = owner.enqueue_thumbnails(thumbnail_root.clone(), scope)
                    {
                        let _ = store::stop_initial_preparation(
                            &owner.catalog,
                            thumbnail_root,
                            "failed".into(),
                            error.message,
                        );
                    }
                } else {
                    let _ = store::stop_initial_preparation(
                        &owner.catalog,
                        thumbnail_root,
                        "interrupted".into(),
                        "Discovery stopped. Resume previews for the indexed photos.".into(),
                    );
                }
                if let Ok(mut active) = owner.active.lock() {
                    active.retain(|scan| scan.id != job_id);
                }
            });
        if let Err(error) = spawned {
            self.active
                .lock()
                .map_err(|_| lock_error())?
                .retain(|scan| scan.id != response.id);
            store::finish_job(
                &self.catalog,
                response.id.clone(),
                "failed".into(),
                "The scan worker could not start; retry scanning this saved folder.".into(),
            )?;
            return Err(AppError::new(
                ErrorCode::WorkerFailed,
                "The scan worker could not start. The folder remains saved.",
            )
            .caused_by(error));
        }
        Ok(Some(response))
    }
    pub fn set_paused(&self, id: String, pause: bool) -> Result<()> {
        let jobs = self.thumbnail_jobs.lock().map_err(|_| lock_error())?;
        let active = self.active.lock().map_err(|_| lock_error())?;
        let (paused, canceled) = if let Some(job) = jobs.iter().find(|job| job.id == id) {
            (&job.paused, &job.cancel)
        } else if let Some(job) = active.iter().find(|job| job.id == id) {
            (&job.paused, &job.cancel)
        } else if id.starts_with("thumbnail:initial:") {
            return self.activities.control(
                &id,
                if pause {
                    ActivityAction::Pause
                } else {
                    ActivityAction::Resume
                },
            );
        } else {
            return Err(invalid("This job is no longer running. Retry it instead."));
        };
        if canceled.load(Ordering::Acquire) {
            return Err(invalid("This job is stopping. Wait before retrying."));
        }
        let job = store::job(&self.catalog, id.clone())?;
        if !matches!(
            job.state.as_str(),
            "queued" | "running" | "pause_requested" | "paused"
        ) {
            return Err(invalid("This job has finished. Retry it instead."));
        }
        paused.request(&self.catalog, &id, pause)?;
        Ok(())
    }
    pub fn retry(self: &Arc<Self>, id: String) -> Result<ScanJob> {
        let job = store::job(&self.catalog, id)?;
        if matches!(
            job.state.as_str(),
            "queued" | "running" | "cancel_requested" | "pause_requested" | "paused"
        ) {
            return Err(invalid(
                "Pause, resume or stop the active job before retrying.",
            ));
        }
        if matches!(job.kind, Some(JobKind::Thumbnails)) {
            self.generate_thumbnails(job.root_id)
        } else {
            let root = store::root(&self.catalog, job.root_id)?;
            self.scan(root.view.id, root.view.filter)
        }
    }
    pub fn cancel(&self, id: String) -> Result<()> {
        {
            // The same gate protects queued initial preparation and admission,
            // so cancellation cannot be undone by the post-discovery handoff.
            let jobs = self.thumbnail_jobs.lock().map_err(|_| lock_error())?;
            if let Some(job) = jobs.iter().find(|job| job.id == id) {
                job.cancel.store(true, Ordering::Relaxed);
                store::cancel_requested(&self.catalog, id)?;
                return Ok(());
            }
            if let Some(root) = id.strip_prefix("thumbnail:initial:")
                && store::stop_initial_preparation(
                    &self.catalog,
                    root.into(),
                    "canceled".into(),
                    "Preview preparation paused. Resume when ready.".into(),
                )?
            {
                if let Some(scan) = self
                    .active
                    .lock()
                    .map_err(|_| lock_error())?
                    .iter_mut()
                    .find(|scan| scan.root_id == root)
                {
                    scan.initial_preview = None;
                }
                return Ok(());
            }
        }

        if let Some(active) = self
            .active
            .lock()
            .map_err(|_| lock_error())?
            .iter()
            .find(|a| a.id == id)
        {
            active.cancel.store(true, Ordering::Relaxed);
            store::cancel_requested(&self.catalog, id)?;
            return Ok(());
        }
        self.reconcile_job_owners()?;
        let job = store::job(&self.catalog, id)?;
        if matches!(
            job.state.as_str(),
            "queued" | "running" | "cancel_requested" | "pause_requested" | "paused"
        ) {
            return Err(invalid(
                "This job is still active. Check Activity and try again.",
            ));
        }
        // A completed worker may have left between rendering and this request.
        // Retain its outcome and let the caller refresh the activity history.
        Ok(())
    }
    fn reconcile_job_owners(&self) -> Result<()> {
        // Match control/admission lock order and hold both through the catalog
        // update. A scan-to-thumbnail handoff retains the scan owner throughout.
        let thumbnails = self.thumbnail_jobs.lock().map_err(|_| lock_error())?;
        let active = self.active.lock().map_err(|_| lock_error())?;
        let mut ids: Vec<String> = thumbnails.iter().map(|job| job.id.clone()).collect();
        for scan in active.iter() {
            ids.push(scan.id.clone());
            ids.push(format!("thumbnail:initial:{}", scan.root_id));
        }
        store::reconcile_job_owners(&self.catalog, ids)
    }
    pub fn cancel_all(&self) {
        #[cfg(feature = "ffmpeg-probe")]
        self.drop_playback_copy();
        self.inspections.stop();
        #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
        self.sync_workflow.cancel_all();
        self.snapshots.cancel_all();
        self.comparisons.stop();
        if let Ok(active) = self.original_cancel.lock()
            && let Some(cancel) = active.as_ref()
        {
            cancel.store(true, Ordering::Relaxed);
        }
        if let Ok(state) = self.monitor.lock()
            && let Some(monitor) = state.as_ref()
        {
            monitor.stop.store(true, Ordering::Relaxed);
        }
        if let Ok(jobs) = self.thumbnail_jobs.lock() {
            for job in jobs.iter() {
                job.cancel.store(true, Ordering::Relaxed);
            }
        }

        if let Ok(active) = self.active.lock() {
            for scan in active.iter() {
                scan.cancel.store(true, Ordering::Relaxed);
            }
        }
        if let Ok(queue) = self.thumbnails.state.lock() {
            queue.cancel.store(true, Ordering::Relaxed);
        }
    }

    fn availability(root: &store::RootRecord) -> &'static str {
        match native::open_root(&root.path, Some(&root.identity))
            .and_then(|file| native::volume_token(&file))
        {
            Ok(volume) if volume == root.volume => "online",
            Ok(_) => "needs_relink",
            Err(error) if error.code == ErrorCode::Conflict => "needs_relink",
            Err(_) => match fs::symlink_metadata(&root.path) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => "offline",
                Err(_) => "inaccessible",
                Ok(m) if m.file_type().is_symlink() => "needs_relink",
                _ => "inaccessible",
            },
        }
    }
    pub fn status(self: &Arc<Self>) -> Result<LibraryStatus> {
        let _cache = self.cache_gate.read().map_err(|_| lock_error())?;
        self.reconcile_job_owners()?;
        let active_roots: Vec<_> = self
            .active
            .lock()
            .map_err(|_| lock_error())?
            .iter()
            .map(|scan| scan.root_id.clone())
            .collect();
        for root in store::roots(&self.catalog)? {
            if active_roots.contains(&root.view.id) {
                continue;
            }
            let availability = Self::availability(&root);
            if availability != root.view.availability {
                if availability == "online"
                    && matches!(root.view.availability.as_str(), "offline" | "inaccessible")
                {
                    let mut recovery = self.recovery.lock().map_err(|_| lock_error())?;
                    if !recovery.contains(&root.view.id) {
                        recovery.push_back(root.view.id.clone());
                    }
                }
                store::set_availability(&self.catalog, root.view.id, availability.into())?;
            }
        }
        if active_roots.is_empty() {
            let next = self.recovery.lock().map_err(|_| lock_error())?.pop_front();
            if let Some(id) = next {
                let root = store::root(&self.catalog, id.clone())?;
                if root.view.availability == "online"
                    && let Err(error) = self.scan(id.clone(), root.view.filter)
                {
                    self.recovery
                        .lock()
                        .map_err(|_| lock_error())?
                        .push_back(id);
                    if error.code != ErrorCode::Busy {
                        return Err(error);
                    }
                }
            }
        }
        let monitoring = self
            .monitor
            .lock()
            .map_err(|_| lock_error())?
            .as_ref()
            .map(|monitor| {
                monitor
                    .views
                    .lock()
                    .map(|views| views.clone())
                    .map_err(|_| lock_error())
            })
            .transpose()?;
        let folder_sync_active = self.comparisons.active_job();
        #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
        let folder_sync_active = match (folder_sync_active, self.sync_workflow.active_job()) {
            (Some(true), _) | (_, Some(true)) => Some(true),
            (Some(false), Some(false)) => Some(false),
            _ => None,
        };
        Ok(LibraryStatus {
            activity_queue: Some(self.activities.snapshot()?),
            backup_active: self.snapshots.active_job(),
            folder_sync_active,
            playback_job: self.playback_job()?,
            inspection_jobs: Some(self.inspection_jobs()?),
            import_destination: Some(super::import_destination::load(&self.catalog)?),
            original_jobs: Some(super::original_jobs::list(&self.catalog)?),
            copy_jobs: Some(super::operation_jobs::list(&self.catalog)?),
            monitoring,
            roots: store::roots(&self.catalog)?
                .into_iter()
                .map(|r| r.view)
                .collect(),
            jobs: store::jobs(&self.catalog)?,
            revision: store::revision(&self.catalog)?,
            preview_generation: self
                .thumbnails
                .state
                .lock()
                .map_err(|_| lock_error())?
                .generation
                .to_string(),
            metadata_available: workers::helper_available(&self.options.workers),
            preview_available: self.options.workers.executable.is_file(),
        })
    }

    pub fn relink(
        self: &Arc<Self>,
        id: String,
        path: PathBuf,
        expected: Option<FileIdentity>,
    ) -> Result<ScanJob> {
        self.relink_inner(id, path, expected.map(|id| (id, None)))
    }
    pub fn relink_verified(
        self: &Arc<Self>,
        id: String,
        path: PathBuf,
        expected: (FileIdentity, String),
    ) -> Result<ScanJob> {
        self.relink_inner(id, path, Some((expected.0, Some(expected.1))))
    }
    fn relink_inner(
        self: &Arc<Self>,
        id: String,
        path: PathBuf,
        expected: Option<(FileIdentity, Option<String>)>,
    ) -> Result<ScanJob> {
        let root = store::root(&self.catalog, id.clone())?;
        let handle = native::open_root(&path, expected.as_ref().map(|e| &e.0))?;
        let identity = filesystem::identity(&handle)?;
        let volume = native::volume_token(&handle)?;
        if expected
            .as_ref()
            .and_then(|e| e.1.as_ref())
            .is_some_and(|v| v != &volume)
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The selected volume changed. Choose the folder again before relinking.",
            ));
        }
        let canonical = path.canonicalize()?;
        let _scope = self.admit_library_location(&canonical, &identity, &volume)?;
        let samples = store::sample_assets(&self.catalog, id.clone())?;
        if samples.is_empty() && (volume != root.volume || identity.file != root.identity.file) {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "This root has no readable content samples to establish a new location. Restore its original folder or add a separate root.",
            ));
        }
        for (relative, digest) in samples {
            let file = native::open_asset(&canonical, &identity, &volume, &relative)?;
            if blake3::hash(&workers::read_input(file)?).to_hex().as_str() != digest {
                return Err(AppError::new(
                    ErrorCode::Conflict,
                    "Relink samples do not match the saved library. Existing catalog entries were retained.",
                ));
            }
        }
        let permit = self.scan_gate.try_start_exclusive()?;
        self.ensure_work_admission()?;
        self.check_overlap(&canonical, &identity, Some(&id))?;
        self.stop_library_jobs(&id)?;
        if self.snapshots.root_busy(&id)? {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Snapshot work is stopping. The current root is retained; retry relinking after it stops.",
            ));
        }
        #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
        if self.sync_workflow.has_active_root(&id)? {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Readable-copy work is stopping. The current root is retained; retry relinking after it stops.",
            ));
        }
        #[cfg(any(test, feature = "copy-workflow"))]
        if self.copy_workflow.has_active_root(&id)? {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Organization work is stopping. The current root is retained; retry relinking after it stops.",
            ));
        }
        store::relink(&self.catalog, id.clone(), canonical, identity, volume)?;
        self.start_with_permit(id, root.view.filter, permit)
    }

    pub fn query(
        &self,
        query: AssetQuery,
        cursor: Option<String>,
        limit: u32,
    ) -> Result<AssetPage> {
        store::query(&self.catalog, query, cursor, limit)
    }
    pub fn detail(&self, id: String) -> Result<AssetDetail> {
        store::detail(&self.catalog, id)
    }
    /// Freeze exactly the requested rows. The caller reviews the rendered pixels
    /// before publication, so later tag, album and rotation edits cannot leak in.
    pub fn share_assets(&self, source: ShareSource) -> Result<(Option<String>, Vec<AssetSummary>)> {
        self.catalog.call(move |db| {
            let album = match &source {
                ShareSource::Album { query, .. } => Some(match &query.album_id {
                    Some(id) => super::catalog_metadata::collection(db, id)?.name,
                    None => query.tag.clone(),
                }),
                _ => None,
            };
            Ok((album, store::share_assets(db, source)?))
        })
    }
    pub fn catalog_metadata(
        &self,
        request: super::catalog_metadata::model::CatalogMetadataRequest,
    ) -> Result<super::catalog_metadata::model::CatalogMetadataReply> {
        super::catalog_metadata::request(&self.catalog, request)
    }
    pub fn map_view(
        &self,
        query: AssetQuery,
        bounds: super::geography::MapBounds,
        zoom: u8,
    ) -> Result<super::geography::MapView> {
        super::geography::query(&self.catalog, query, bounds, zoom)
    }
    pub fn neighbors(&self, query: AssetQuery, id: String) -> Result<AssetNeighbors> {
        store::neighbors(&self.catalog, query, id)
    }
    pub fn buckets(&self, query: AssetQuery) -> Result<Vec<DateBucket>> {
        store::buckets(&self.catalog, query)
    }
    pub fn freeze(&self, query: AssetQuery) -> Result<SelectionToken> {
        store::freeze(&self.catalog, query)
    }
    pub fn seek(&self, query: AssetQuery, year: String, limit: u32) -> Result<AssetPage> {
        store::seek(&self.catalog, query, year, limit)
    }
    pub fn seek_date(&self, query: AssetQuery, period: String, limit: u32) -> Result<AssetPage> {
        store::seek_date(&self.catalog, query, period, limit)
    }
    pub fn annotate(&self, selection: AssetSelection, patch: AnnotationPatch) -> Result<u32> {
        store::annotate(&self.catalog, selection, patch)
    }
    pub fn add_tags(&self, selection: AssetSelection, tags: Vec<String>) -> Result<u32> {
        store::add_tags(&self.catalog, selection, tags)
    }
    pub fn people_cache(
        &self,
        root: Option<String>,
        after: Option<String>,
    ) -> Result<PeopleCachePage> {
        store::cache_page(&self.catalog, root, after)
    }
    pub fn people_cache_hits(&self, ids: Vec<String>) -> Result<Vec<String>> {
        store::cache_hits(&self.catalog, ids)
    }
    pub fn cache_people_photo(&self, photo: CachedPhoto) -> Result<()> {
        store::cache_photo(&self.catalog, photo)
    }
    pub fn clear_people_cache(&self, root: Option<String>) -> Result<()> {
        store::clear_cache(&self.catalog, root)
    }

    pub fn merge_people(&self, photos: Vec<MergeFace>, name: String) -> Result<u32> {
        store::merge_people(&self.catalog, photos, name)
    }
    pub fn tag_person(&self, photos: Vec<ReviewedFace>, name: String) -> Result<u32> {
        store::save_person(&self.catalog, photos, None, Some(name.trim().into()))
    }
    pub fn edit_person(
        &self,
        photos: Vec<ReviewedFace>,
        previous: String,
        name: Option<String>,
    ) -> Result<u32> {
        store::save_person(&self.catalog, photos, Some(previous), name)
    }
    pub fn update_mode(&self, id: String, mode: RootMode) -> Result<()> {
        let root = store::root(&self.catalog, id)?;
        if root.view.mode == mode {
            return Ok(());
        }
        let _scope = self.admit_library_location(&root.path, &root.identity, &root.volume)?;
        store::update_mode(&self.catalog, root, mode)
    }
    pub fn job_details(&self, id: String) -> Result<JobDetail> {
        Ok(JobDetail {
            job: store::job(&self.catalog, id.clone())?,
            entries: store::job_entries(&self.catalog, id)?,
        })
    }
    pub fn folders(&self, id: String) -> Result<Vec<FolderEntry>> {
        self.catalog.call(move|db|Ok(db.prepare("SELECT folder,count(*) FROM assets WHERE root_id=? AND is_media=1 AND presence<>'excluded' GROUP BY folder ORDER BY folder LIMIT 10000")?.query_map([id],|row|Ok(FolderEntry{path:row.get(0)?,count:row.get(1)?}))?.collect::<rusqlite::Result<_>>()?))
    }
    pub fn tags(&self) -> Result<Vec<String>> {
        self.catalog.call(|db|Ok(db.prepare("SELECT DISTINCT value FROM assets,json_each(assets.tags) WHERE is_media=1 ORDER BY value LIMIT 5000")?.query_map([],|row|row.get(0))?.collect::<rusqlite::Result<_>>()?))
    }

    pub fn filter_preview(&self, filter: ScanFilter, paths: Vec<String>) -> Result<Vec<String>> {
        if paths.len() > 32 || paths.iter().any(|p| p.len() > 2048) {
            return Err(invalid("Preview at most 32 bounded relative paths."));
        }
        let filter = CompiledFilter::new(filter)?;
        paths
            .into_iter()
            .map(|path| {
                let relative = Path::new(&path);
                if relative.is_absolute()
                    || relative
                        .components()
                        .any(|c| matches!(c, std::path::Component::ParentDir))
                {
                    return Err(invalid("Filter previews require root-relative paths."));
                }
                let mut reason = None;
                for parent in relative
                    .ancestors()
                    .skip(1)
                    .filter(|p| !p.as_os_str().is_empty())
                {
                    let hidden = parent
                        .file_name()
                        .is_some_and(|n| n.to_string_lossy().starts_with('.'));
                    reason = reason.or(filter.directory_reason(parent, hidden));
                }
                let hidden = relative
                    .file_name()
                    .is_some_and(|n| n.to_string_lossy().starts_with('.'));
                Ok(format!(
                    "{path}: {}",
                    reason
                        .or(filter.file_reason(relative, hidden, 0, None))
                        .unwrap_or("Included; size/date and OS attributes require a real file")
                ))
            })
            .collect()
    }

    fn validate_thumbnail_key(key: &ThumbnailKey) -> Result<()> {
        if uuid::Uuid::parse_str(&key.asset_id).is_err()
            || key.revision.len() != 64
            || !key.revision.bytes().all(|b| b.is_ascii_hexdigit())
            || !crate::rendition::supported_edge(key.edge)
        {
            return Err(invalid("Invalid thumbnail identity, revision or size."));
        }
        Ok(())
    }
    fn cache_path(&self, key: &str) -> Result<PathBuf> {
        if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(invalid("Invalid owned cache key."));
        }
        Ok(self
            .options
            .data_directory
            .join("thumbnails")
            .join(format!("{key}.png")))
    }
    fn indexed_preview<'a>(
        &self,
        tier: &'a PreviewTier,
        found: &std::collections::HashSet<String>,
    ) -> Result<Option<&'a str>> {
        for hash in &tier.hashes {
            if found.contains(hash) && self.cache_path(hash)?.is_file() {
                return Ok(Some(hash));
            }
        }
        Ok(None)
    }
    fn existing_preview(
        &self,
        key: &ThumbnailKey,
        access: store::CacheAccess,
    ) -> Result<Option<String>> {
        Self::validate_thumbnail_key(key)?;
        let tier = PreviewTier::new(key, key.edge);
        let candidates: Vec<_> = tier.hashes.iter().map(String::as_str).collect();
        let found = store::cache_lookup(&self.catalog, &candidates, access)?;
        Ok(self.indexed_preview(&tier, &found)?.map(str::to_owned))
    }
    pub fn thumbnails(
        &self,
        keys: Vec<ThumbnailKey>,
        generation: String,
    ) -> Result<Vec<ThumbnailResult>> {
        self.thumbnail_results(keys, generation, false)
    }
    /// Catalog/owned-cache status only: never advances/cancels the work queue,
    /// opens an original or schedules a worker, even for uncached online items.
    pub fn cached_thumbnails(
        &self,
        keys: Vec<ThumbnailKey>,
        generation: String,
    ) -> Result<Vec<ThumbnailResult>> {
        self.thumbnail_results(keys, generation, true)
    }
    fn thumbnail_results(
        &self,
        keys: Vec<ThumbnailKey>,
        generation: String,
        cache_only: bool,
    ) -> Result<Vec<ThumbnailResult>> {
        let _perf_span = Span::new(Metric::ThumbnailBatch, Endpoint::Worker);
        let _cache = self.cache_gate.read().map_err(|_| lock_error())?;
        if self.maintenance.load(Ordering::Acquire) {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Preview cache maintenance is running.",
            ));
        }
        if keys.len() > 64 || generation.len() > 20 {
            return Err(invalid("Request at most 64 visible thumbnails."));
        }
        let generation: u64 = generation
            .parse()
            .map_err(|_| invalid("Invalid preview generation."))?;
        if !cache_only
            && generation
                < self
                    .thumbnails
                    .state
                    .lock()
                    .map_err(|_| lock_error())?
                    .generation
        {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Preview request superseded.",
            ));
        }
        // One bounded cache-index snapshot and one lean asset/root projection,
        // rather than a catalog round trip for every policy/tier/asset.
        let mut requests = Vec::with_capacity(keys.len());
        for key in &keys {
            Self::validate_thumbnail_key(key)?;
            let tiers = crate::rendition::EDGES
                .iter()
                .rev()
                .copied()
                .filter(|edge| *edge <= key.edge)
                .map(|edge| PreviewTier::new(key, edge))
                .collect::<Vec<_>>();
            requests.push(tiers);
        }
        let candidates: Vec<_> = requests
            .iter()
            .flatten()
            .flat_map(|tier| tier.hashes.iter().map(String::as_str))
            .collect();
        let found = store::cache_lookup(&self.catalog, &candidates, store::CacheAccess::RecordUse)?;
        let statuses = store::preview_statuses(
            &self.catalog,
            keys.iter().map(|key| key.asset_id.clone()).collect(),
        )?;
        let mut output = Vec::with_capacity(keys.len());
        let mut pending = Vec::new();
        for (key, tiers) in keys.into_iter().zip(requests) {
            let asset = statuses
                .get(&key.asset_id)
                .ok_or_else(|| invalid("The requested preview asset is unavailable."))?;
            let mut cached = false;
            let mut fallback_edge = None;
            if asset.revision == key.revision {
                for tier in &tiers {
                    if self.indexed_preview(tier, &found)?.is_some() {
                        if tier.edge == key.edge {
                            cached = true;
                        } else {
                            fallback_edge = Some(tier.edge);
                            break;
                        }
                    }
                }
            }
            let error = if asset.revision != key.revision {
                Some("The source revision changed; refresh this view.".into())
            } else if cached {
                None
            } else if asset.presence != "present"
                || !matches!(asset.root_availability.as_str(), "online" | "scanning")
            {
                Some("Reconnect the original to generate this preview.".into())
            } else if let Some(error) = asset.failure(key.edge) {
                Some(error)
            } else if asset.metadata_state == "placeholder" {
                Some("Download this original explicitly before generating a preview.".into())
            } else {
                None
            };
            let state = if error.is_some() {
                "unavailable"
            } else if cached {
                "ready"
            } else {
                "pending"
            };
            output.push(ThumbnailResult {
                fallback_edge,
                asset_id: key.asset_id.clone(),
                revision: key.revision.clone(),
                edge: key.edge,
                state: state.into(),
                error,
            });
            if state == "pending" {
                pending.push(key);
            }
        }
        if cache_only {
            return Ok(output);
        }
        let mut queue = self.thumbnails.state.lock().map_err(|_| lock_error())?;
        if generation < queue.generation {
            return Err(AppError::new(
                ErrorCode::Busy,
                "Preview request superseded.",
            ));
        }
        if queue.generation != generation {
            queue.cancel.store(true, Ordering::Relaxed);
            queue.pending.clear();
            queue.cancel = Arc::new(AtomicBool::new(false));
            queue.generation = generation;
        }
        for key in pending {
            if queue.pending.len() >= 64 {
                break;
            }
            if !queue.inflight.iter().any(|active| same_key(active, &key))
                && !queue.pending.iter().any(|task| {
                    task.key.asset_id == key.asset_id
                        && task.key.revision == key.revision
                        && task.key.edge == key.edge
                })
            {
                let cancel = queue.cancel.clone();
                queue.pending.push_back(ThumbnailWork {
                    key,
                    cancel,
                    queued: performance::clock(),
                });
            }
        }
        self.thumbnails.changed.notify_all();
        Ok(output)
    }

    fn build_thumbnail(
        &self,
        key: &ThumbnailKey,
        runtime: &tokio::runtime::Runtime,
        cancel: Arc<AtomicBool>,
        class: Class,
    ) -> Result<()> {
        let _perf_span = Span::new(Metric::ThumbnailBuild, Endpoint::Worker);
        let _cache = self.cache_gate.read().map_err(|_| lock_error())?;
        if self.maintenance.load(Ordering::Acquire) || cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let (root_id, relative, revision) =
            store::asset_native(&self.catalog, key.asset_id.clone())?;
        if revision != key.revision {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "Preview revision changed.",
            ));
        }
        let root = store::root(&self.catalog, root_id)?;
        let file = native::open_asset(&root.path, &root.identity, &root.volume, &relative)?;
        let _lease = self.resources.acquire(
            filesystem::identity(&file)?.volume,
            class,
            Work::Rendition,
            &cancel,
        )?;
        // The gallery and the background job can ask for the same size.
        // Check under the volume lease, after any earlier publisher finishes.
        if cancel.load(Ordering::Relaxed)
            || self
                .existing_preview(key, store::CacheAccess::RecordUse)?
                .is_some()
        {
            return Ok(());
        }
        if native::revision(&file)? != revision {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "The original changed. Rescan the folder.",
            ));
        }
        let report = runtime.block_on(workers::thumbnail_file(
            &self.options.workers,
            file,
            key.edge,
            crate::media::PreviewFormat::from_extension(
                relative
                    .extension()
                    .and_then(|value| value.to_str())
                    .unwrap_or_default(),
            ),
            cancel.clone(),
        ))?;
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        crate::rendition::validate(&report, key.edge)?;
        Self::validate_thumbnail_key(key)?;
        let hash = cache_hash(key, key.edge, THUMBNAIL_POLICY);
        let path = self.cache_path(&hash)?;
        if !path.try_exists()? {
            let mut staged = tempfile::NamedTempFile::new_in(
                path.parent()
                    .ok_or_else(|| invalid("Missing cache directory."))?,
            )?;
            staged.write_all(&report.png)?;
            performance::record_at(
                Metric::Write,
                Endpoint::Cache,
                performance::file_volume(staged.as_file()),
                0,
                report.png.len() as u64,
            );
            staged.as_file().sync_all()?;
            let staged = staged.into_temp_path();
            match publish_cache_noreplace(&staged, &path) {
                Ok(()) => {}
                Err(error) if error.code == ErrorCode::Conflict => {}
                Err(error) => return Err(error),
            }
        }
        let existing = filesystem::open_readonly(&path)?;
        if existing.metadata()?.len() != report.png.len() as u64
            || workers::read_input_at(existing, Endpoint::Cache)? != report.png
        {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "An unexpected cache file was retained. Preview unavailable.",
            ));
        }
        // Discard the result if a writer replaced or changed the source while the child ran.
        let current = native::open_asset(&root.path, &root.identity, &root.volume, &relative)?;
        if native::revision(&current)? != revision {
            return Err(AppError::new(
                ErrorCode::Conflict,
                "Source changed during preview generation. Rescan the folder.",
            ));
        }
        for removed in store::cache_add(
            &self.catalog,
            hash,
            key.asset_id.clone(),
            key.revision.clone(),
            key.edge,
            report.png.len() as i64,
        )? {
            // Only keys positively owned by the cache index are eligible. No
            // suffix-based cleanup of unknown or original files is performed.
            let obsolete = self.cache_path(&removed)?;
            match fs::remove_file(obsolete) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(error.into()),
            }
        }
        if let Some((width, height)) = report.display_dimensions {
            store::preview_dimensions(&self.catalog, key.clone(), width, height)?;
        }
        store::preview_state_for_edge(&self.catalog, key.clone(), None)
    }
    pub fn cached_thumbnail(&self, key: ThumbnailKey, policy: &str) -> Result<Vec<u8>> {
        self.try_cached_thumbnail(key, policy)?
            .ok_or_else(|| AppError::new(ErrorCode::Io, "Preview is not cached."))
    }
    pub fn try_cached_thumbnail(&self, key: ThumbnailKey, policy: &str) -> Result<Option<Vec<u8>>> {
        let _perf_span = Span::new(Metric::Read, Endpoint::Cache);
        let _cache = self.cache_gate.read().map_err(|_| lock_error())?;
        if policy != THUMBNAIL_POLICY {
            return Err(invalid("Unknown preview processing policy."));
        }
        // The viewport batch already recorded recency. Recheck ownership for
        // every image without committing another catalog write per tile.
        let Some(hash) = self.existing_preview(&key, store::CacheAccess::ReadOnly)? else {
            return Ok(None);
        };
        let file = filesystem::open_readonly(&self.cache_path(&hash)?)?;
        let metadata = file.metadata()?;
        let budget = crate::rendition::png_budget(key.edge)?;
        if !metadata.is_file() || metadata.len() > budget as u64 {
            return Err(invalid("Invalid cached preview."));
        }
        let volume = performance::file_volume(&file);
        let mut bytes = Vec::with_capacity(metadata.len() as usize);
        file.take(budget as u64 + 1).read_to_end(&mut bytes)?;
        if bytes.len() > budget {
            return Err(invalid("Invalid cached preview size."));
        }
        if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            return Err(invalid("Invalid cached preview format."));
        }
        performance::record_at(Metric::Read, Endpoint::Cache, volume, 0, bytes.len() as u64);
        Ok(Some(bytes))
    }
}
impl Drop for Library {
    fn drop(&mut self) {
        #[cfg(any(test, feature = "backup-workflow", feature = "fixture-probes"))]
        self.sync_workflow.cancel_all();
        self.snapshots.cancel_all();
        self.comparisons.stop();
        if let Ok(state) = self.monitor.lock()
            && let Some(monitor) = state.as_ref()
        {
            monitor.stop.store(true, Ordering::Relaxed);
        }
        if let Ok(mut queue) = self.thumbnails.state.lock() {
            queue.closed = true;
            queue.cancel.store(true, Ordering::Relaxed);
            queue.pending.clear();
            self.thumbnails.changed.notify_all();
        }
    }
}

#[cfg(test)]
mod maintenance_tests {
    use super::*;
    #[test]
    fn scan_scope_conflicts_are_rejected_before_catalog_job_creation() {
        use crate::jobs::operation_locks::{Access, Registry, Scope};
        let (_run, library, root) = removal_fixture();
        let record = store::root(&library.catalog, root.clone()).unwrap();
        let chain = filesystem::DirectoryChain::open(&record.path.canonicalize().unwrap()).unwrap();
        let writer = Registry::shared()
            .try_acquire(vec![Scope::new(chain, Access::Write)])
            .unwrap();
        assert_eq!(
            library
                .scan(root.clone(), ScanFilter::default())
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        assert!(store::jobs(&library.catalog).unwrap().is_empty());
        assert!(library.scan_gate.try_start().is_ok());
        assert_eq!(
            fs::read(record.path.join("original.txt")).unwrap(),
            b"generated source retained"
        );
        drop(writer);
        let chain = filesystem::DirectoryChain::open(&record.path.canonicalize().unwrap()).unwrap();
        assert!(
            Registry::shared()
                .try_acquire(vec![Scope::new(chain, Access::Read)])
                .is_ok()
        );
    }
    fn removal_fixture() -> (tempfile::TempDir, Arc<Library>, String) {
        let data = tempfile::tempdir().unwrap();
        let catalog = Arc::new(Catalog::open(data.path().join("fixture.stillharbour")).unwrap());
        let library = Library::new(
            catalog,
            LibraryOptions {
                data_directory: data.path().to_owned(),
                workers: workers::WorkerPaths {
                    executable: data.path().join("missing-worker"),
                    exiftool: None,
                    working_directory: data.path().join("worker"),
                },
            },
        )
        .unwrap();
        let root = fixture_root(&library, &data.path().join("generated-source"));
        (data, library, root)
    }
    fn fixture_root(library: &Library, path: &Path) -> String {
        fs::create_dir(path).unwrap();
        fs::write(path.join("original.txt"), b"generated source retained").unwrap();
        let handle = filesystem::open_directory_readonly(path).unwrap();
        store::add_root(
            &library.catalog,
            path.to_owned(),
            filesystem::identity(&handle).unwrap(),
            native::volume_token(&handle).unwrap(),
            "Generated fixture".into(),
            RootMode::Referenced,
            ScanFilter::default(),
        )
        .unwrap()
    }
    #[test]
    fn status_recovers_ownerless_jobs_beyond_the_visible_history_limit() {
        let (data, library, root) = removal_fixture();
        let saved_root = root.clone();
        library.catalog.call(move |db| {
            for (index, state) in ["queued", "running", "paused", "pause_requested", "cancel_requested"]
                .into_iter().cycle().take(40).enumerate()
            {
                db.execute("INSERT INTO scans(id,root_id,state,message,started_at,indexed,errors) VALUES(?,?,?,'Old work','fixture',7,1)", rusqlite::params![format!("thumbnail:orphan:{index}"), saved_root, state])?;
            }
            Ok(())
        }).unwrap();
        let scan = store::begin_job(&library.catalog, root.clone(), ScanFilter::default()).unwrap();
        store::issue(
            &library.catalog,
            scan.id.clone(),
            "generated".into(),
            "Issue".into(),
            "Retained evidence".into(),
        )
        .unwrap();
        let status = library.status().unwrap();
        assert!(status.jobs.iter().all(|job| job.state == "interrupted"));
        assert_eq!(library.status().unwrap().revision, status.revision);
        let active: u32 = library
            .catalog
            .call(|db| {
                Ok(db.query_row(
                    "SELECT count(*) FROM scans WHERE state<>'interrupted'",
                    [],
                    |row| row.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(active, 0);
        let retained = store::job(&library.catalog, "thumbnail:orphan:39".into()).unwrap();
        assert_eq!((retained.indexed, retained.errors), (7, 1));
        assert_eq!(
            store::job_entries(&library.catalog, scan.id).unwrap().len(),
            1
        );
        assert!(
            store::root(&library.catalog, root)
                .unwrap()
                .view
                .last_scan
                .is_none()
        );
        assert_eq!(
            fs::read(data.path().join("generated-source/original.txt")).unwrap(),
            b"generated source retained"
        );
    }
    #[test]
    fn status_preserves_live_jobs_and_the_pending_discovery_handoff() {
        let (_data, library, root) = removal_fixture();
        let scan = store::begin_job(&library.catalog, root.clone(), ScanFilter::default()).unwrap();
        library.active.lock().unwrap().push(ActiveScan {
            initial_preview: None,
            id: scan.id.clone(),
            root_id: root.clone(),
            paused: Arc::new(super::super::job_control::PauseControl::default()),
            cancel: Arc::new(AtomicBool::new(false)),
        });
        let initial = format!("thumbnail:initial:{root}");
        assert_eq!(
            library
                .status()
                .unwrap()
                .jobs
                .iter()
                .find(|job| job.id == initial)
                .unwrap()
                .state,
            "queued"
        );
        assert_eq!(
            store::job(&library.catalog, scan.id.clone()).unwrap().state,
            "running"
        );
        // Simulate ownership passing to the thumbnail queue before the scan exits.
        library
            .thumbnail_jobs
            .lock()
            .unwrap()
            .push(rendition_jobs::ThumbnailJob {
                id: initial.clone(),
                root_id: root,
                paused: Arc::new(super::super::job_control::PauseControl::default()),
                cancel: Arc::new(AtomicBool::new(false)),
            });
        library.active.lock().unwrap().clear();
        for state in [
            "queued",
            "running",
            "paused",
            "pause_requested",
            "cancel_requested",
        ] {
            store::thumbnail_job_state(
                &library.catalog,
                initial.clone(),
                state.into(),
                "Live work".into(),
            )
            .unwrap();
            assert_eq!(
                library
                    .status()
                    .unwrap()
                    .jobs
                    .iter()
                    .find(|job| job.id == initial)
                    .unwrap()
                    .state,
                state
            );
        }
        assert_eq!(
            store::job(&library.catalog, scan.id).unwrap().state,
            "interrupted"
        );
        library.thumbnail_jobs.lock().unwrap().clear();
        assert!(
            library
                .status()
                .unwrap()
                .jobs
                .iter()
                .all(|job| job.state == "interrupted")
        );
    }
    #[test]
    fn cancel_recovers_ownerless_work_and_accepts_an_already_finished_job() {
        let (_data, library, root) = removal_fixture();
        let job = store::begin_job(&library.catalog, root.clone(), ScanFilter::default()).unwrap();
        library.cancel(job.id.clone()).unwrap();
        assert_eq!(
            store::job(&library.catalog, job.id.clone()).unwrap().state,
            "interrupted"
        );
        for state in ["completed", "partial", "failed", "canceled", "interrupted"] {
            store::finish_job(
                &library.catalog,
                job.id.clone(),
                state.into(),
                "Retained outcome".into(),
            )
            .unwrap();
            library.cancel(job.id.clone()).unwrap();
            assert_eq!(
                store::job(&library.catalog, job.id.clone()).unwrap().state,
                state
            );
        }
        store::thumbnail_job_state(
            &library.catalog,
            format!("thumbnail:initial:{root}"),
            "completed".into(),
            "Prepared".into(),
        )
        .unwrap();
        let thumbnail = store::begin_thumbnail_job(&library.catalog, root).unwrap();
        assert!(!thumbnail.id.starts_with("thumbnail:initial:"));
        library.cancel(thumbnail.id.clone()).unwrap();
        assert_eq!(
            store::job(&library.catalog, thumbnail.id).unwrap().state,
            "interrupted"
        );
        assert!(library.cancel("unknown-job".into()).is_err());
    }
    #[test]
    fn queued_thumbnail_work_coalesces_and_cancel_drains_its_owner() {
        let (_data, library, root) = removal_fixture();
        let gate = library.thumbnail_job_gate.try_start().unwrap();
        let job = library.generate_thumbnails(root.clone()).unwrap();
        assert_eq!(library.generate_thumbnails(root).unwrap().id, job.id);
        assert_eq!(library.status().unwrap().jobs[0].state, "queued");
        library.cancel(job.id.clone()).unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while !library.thumbnail_jobs.lock().unwrap().is_empty() {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        library.cancel(job.id.clone()).unwrap();
        assert_eq!(
            store::job(&library.catalog, job.id).unwrap().state,
            "canceled"
        );
        drop(gate);
    }
    fn simulated_scan(library: &Arc<Library>, root: &str) -> (String, std::thread::JoinHandle<()>) {
        let permit = library.scan_gate.try_start().unwrap();
        let cancel = permit.cancellation();
        let job = store::begin_job(&library.catalog, root.into(), ScanFilter::default()).unwrap();
        library.active.lock().unwrap().push(ActiveScan {
            initial_preview: None,
            paused: Arc::new(super::super::job_control::PauseControl::default()),
            id: job.id.clone(),
            root_id: root.into(),
            cancel: cancel.clone(),
        });
        let owner = library.clone();
        let id = job.id.clone();
        let worker = std::thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(5);
            while !cancel.load(Ordering::Relaxed) {
                assert!(Instant::now() < deadline);
                std::thread::sleep(Duration::from_millis(5));
            }
            assert!(owner.ensure_work_admission().is_err());
            store::finish_job(
                &owner.catalog,
                id,
                "canceled".into(),
                "Stopped at fixture boundary".into(),
            )
            .unwrap();
            owner.active.lock().unwrap().clear();
            drop(permit);
        });
        (job.id, worker)
    }
    #[test]
    fn file_scan_waits_behind_people_and_can_be_paused_before_it_starts() {
        let (_data, library, root) = removal_fixture();
        let (faces, _permit) = library.reserve_people_scan().unwrap();
        assert_eq!(faces.try_turn().unwrap(), ActivityState::Running);
        let scan = library.scan(root.clone(), ScanFilter::default()).unwrap();
        assert_eq!(scan.state, "queued");
        assert_eq!(
            library.scan(root, ScanFilter::default()).unwrap().id,
            scan.id
        );
        library.set_paused(scan.id.clone(), true).unwrap();
        assert_eq!(
            store::job(&library.catalog, scan.id.clone()).unwrap().state,
            "paused"
        );
        drop(faces);
        library.set_paused(scan.id.clone(), false).unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while !library.scan_idle() || !library.thumbnail_jobs.lock().unwrap().is_empty() {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(
            store::job(&library.catalog, scan.id).unwrap().state,
            "completed"
        );
    }

    #[test]
    fn first_scan_reserves_previews_and_starts_queued_people_only_on_a_safe_turn() {
        let (_data, library, root) = removal_fixture();
        let held = library.activities.reserve("fixture".into(), true).unwrap();
        assert_eq!(held.try_turn().unwrap(), ActivityState::Running);
        let job = library.scan(root.clone(), ScanFilter::default()).unwrap();
        let preview = format!("thumbnail:initial:{root}");
        let (faces, _permit) = library.reserve_people_scan().unwrap();
        let queue = library.status().unwrap().activity_queue.unwrap();
        assert_eq!(queue[1].id, job.id);
        assert_eq!(queue[2].id, preview);
        assert!(!queue[2].ready);
        assert_eq!(queue[3].id, faces.id());
        library
            .activity_control(preview.clone(), ActivityAction::Pause)
            .unwrap();
        assert_eq!(faces.try_turn().unwrap(), ActivityState::Queued);
        drop(held);
        let deadline = Instant::now() + Duration::from_secs(10);
        while faces.try_turn().unwrap() != ActivityState::Running {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(
            store::job(&library.catalog, job.id).unwrap().state,
            "completed"
        );
        let queue = library.activities.snapshot().unwrap();
        assert_eq!(queue[0].state, ActivityState::Paused);
        assert!(queue[0].ready);
        library
            .activity_control(preview, ActivityAction::Resume)
            .unwrap();
        assert_eq!(
            library.activities.snapshot().unwrap()[0].state,
            ActivityState::Queued
        );
        drop(faces);
        while !library.scan_idle() {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
    }

    #[test]
    fn paused_job_resumes_in_place_and_cancellation_wakes_it() {
        let (_data, library, root) = removal_fixture();
        let job = store::begin_job(&library.catalog, root.clone(), ScanFilter::default()).unwrap();
        let paused = Arc::new(super::super::job_control::PauseControl::default());
        let cancel = Arc::new(AtomicBool::new(false));
        library.active.lock().unwrap().push(ActiveScan {
            initial_preview: None,
            id: job.id.clone(),
            root_id: root,
            paused: paused.clone(),
            cancel: cancel.clone(),
        });
        for cancel_instead in [false, true] {
            library.set_paused(job.id.clone(), true).unwrap();
            let owner = library.clone();
            let id = job.id.clone();
            let (p, c) = (paused.clone(), cancel.clone());
            let finished = Arc::new(AtomicBool::new(false));
            let stop = finished.clone();
            let worker = std::thread::spawn(move || {
                while !stop.load(Ordering::Acquire) && !c.load(Ordering::Acquire) {
                    super::super::job_control::boundary(&owner.catalog, &id, &p, &c).unwrap();
                    std::thread::sleep(Duration::from_millis(1));
                }
            });
            let deadline = Instant::now() + Duration::from_secs(5);
            while store::job(&library.catalog, job.id.clone()).unwrap().state != "paused" {
                assert!(Instant::now() < deadline);
                std::thread::sleep(Duration::from_millis(5));
            }
            assert!(!worker.is_finished());
            // Rapid resume/pause must be acknowledged even if the worker has
            // not left its wait yet; the second request must not get stranded.
            library.set_paused(job.id.clone(), false).unwrap();
            library.set_paused(job.id.clone(), true).unwrap();
            while store::job(&library.catalog, job.id.clone()).unwrap().state != "paused" {
                assert!(Instant::now() < deadline);
                std::thread::sleep(Duration::from_millis(5));
            }
            assert!(library.retry(job.id.clone()).is_err());
            if cancel_instead {
                library.cancel(job.id.clone()).unwrap();
            } else {
                library.set_paused(job.id.clone(), false).unwrap();
            }
            finished.store(true, Ordering::Release);
            worker.join().unwrap();
            assert_eq!(
                store::job(&library.catalog, job.id.clone()).unwrap().state,
                if cancel_instead {
                    "cancel_requested"
                } else {
                    "running"
                }
            );
        }
        assert!(library.set_paused(job.id.clone(), false).is_err());
        library.active.lock().unwrap().clear();
        // A process restart cannot leave a durable paused job looking live.
        store::recover_jobs(&library.catalog).unwrap();
        assert_eq!(
            store::job(&library.catalog, job.id).unwrap().state,
            "interrupted"
        );
    }
    #[test]
    fn job_details_keep_recorded_categories_and_order_for_new_and_legacy_scans() {
        let (_data, library, root) = removal_fixture();
        let job = store::begin_job(&library.catalog, root, ScanFilter::default()).unwrap();
        let cases = [
            ("Excluded", "Outside date range", JobDetailKind::Skipped),
            ("SkippedLink", "Link", JobDetailKind::Skipped),
            (
                "SkippedWithIssue",
                "Blocked",
                JobDetailKind::SkippedWithIssue,
            ),
            (
                "Unsupported",
                "Link or nonregular file was not followed.",
                JobDetailKind::Skipped,
            ),
            (
                "Unsupported",
                "A link, reparse point or cloud placeholder was not traversed or downloaded.",
                JobDetailKind::SkippedWithIssue,
            ),
            ("Unsupported", "Unsupported image", JobDetailKind::Issue),
            ("Io", "Hidden file excluded", JobDetailKind::Issue),
        ];
        for (code, message, _) in cases {
            store::issue(
                &library.catalog,
                job.id.clone(),
                "Excluded: photo.png".into(),
                code.into(),
                message.into(),
            )
            .unwrap();
        }
        let entries = library.job_details(job.id).unwrap().entries;
        assert_eq!(entries.len(), cases.len());
        for (entry, (_, message, kind)) in entries.iter().zip(cases) {
            assert_eq!(entry.kind, kind);
            assert_eq!(entry.path, "Excluded: photo.png");
            assert_eq!(entry.message, message);
        }
    }

    #[test]
    fn older_media_failures_explain_the_missing_reason_without_changing_history() {
        let (_data, library, root) = removal_fixture();
        let job = store::begin_job(&library.catalog, root, ScanFilter::default()).unwrap();
        let original = "The metadata/preview worker could not read this file.";
        store::issue(
            &library.catalog,
            job.id.clone(),
            "example.jpg".into(),
            "WorkerFailed".into(),
            original.into(),
        )
        .unwrap();
        let entries = library.job_details(job.id.clone()).unwrap().entries;
        assert_eq!(entries[0].kind, JobDetailKind::Issue);
        assert!(entries[0].message.contains("did not record why"));
        assert!(entries[0].message.contains("Retry the scan"));
        let stored: String = library
            .catalog
            .call(move |db| {
                Ok(db.query_row(
                    "SELECT message FROM scan_issues WHERE job_id=?",
                    [job.id],
                    |row| row.get(0),
                )?)
            })
            .unwrap();
        assert_eq!(stored, original);
        let thumbnails = store::begin_thumbnail_job(&library.catalog, job.root_id).unwrap();
        store::issue(
            &library.catalog,
            thumbnails.id.clone(),
            "asset-1".into(),
            "WorkerFailed".into(),
            original.into(),
        )
        .unwrap();
        let entries = library.job_details(thumbnails.id).unwrap().entries;
        assert!(entries[0].message.contains("Retry thumbnails"));
    }

    #[test]
    fn monitor_skips_clean_launch_and_only_processes_changed_files() {
        let (data, library, root) = removal_fixture();
        let source = data.path().join("generated-source");
        let nested = source.join("nested");
        fs::create_dir(&nested).unwrap();
        fs::write(nested.join("edit.txt"), b"before").unwrap();
        fs::write(nested.join("remove.txt"), b"retained").unwrap();
        fs::write(source.join(".hidden.txt"), b"ignored").unwrap();
        let wait = |job: ScanJob| {
            let deadline = Instant::now() + Duration::from_secs(15);
            while !library.scan_idle() {
                assert!(Instant::now() < deadline);
                std::thread::sleep(Duration::from_millis(5));
            }
            let done = store::job(&library.catalog, job.id).unwrap();
            assert_eq!(done.state, "completed", "{}", done.message);
            done
        };
        let check = || {
            library
                .check_for_changes(root.clone(), &AtomicBool::new(false))
                .unwrap()
        };
        let first = wait(library.scan(root.clone(), ScanFilter::default()).unwrap());
        assert_eq!(first.processed_files, Some(3));
        let scan_count = || {
            library
                .catalog
                .call(|db| {
                    Ok(db.query_row(
                        "SELECT count(*) FROM scans WHERE id NOT LIKE 'thumbnail:%'",
                        [],
                        |row| row.get::<_, i64>(0),
                    )?)
                })
                .unwrap()
        };
        assert!(check().is_none());
        assert_eq!(scan_count(), 1);
        fs::write(nested.join("edit.txt"), b"edited").unwrap();
        fs::write(nested.join("new.txt"), b"addition").unwrap();
        fs::write(source.join(".hidden.txt"), b"still ignored").unwrap();
        let updated = wait(check().expect("same-size edit and addition"));
        assert_eq!(
            (
                updated.total_files,
                updated.processed_files,
                updated.discovered
            ),
            (Some(2), Some(2), 2)
        );
        assert!(check().is_none());
        fs::rename(nested.join("remove.txt"), data.path().join("retained.txt")).unwrap();
        let removed = wait(check().expect("removal only"));
        assert_eq!(removed.processed_files, Some(0));
        assert_eq!(
            library
                .catalog
                .call(|db| Ok(db.query_row(
                    "SELECT presence FROM assets WHERE name='remove.txt'",
                    [],
                    |r| r.get::<_, String>(0)
                )?))
                .unwrap(),
            "missing"
        );
        assert!(check().is_none());
        fs::create_dir(nested.join("empty")).unwrap();
        assert_eq!(wait(check().expect("empty directory")).discovered, 0);
        assert!(check().is_none());
        assert_eq!(
            fs::read(source.join("original.txt")).unwrap(),
            b"generated source retained"
        );
        assert_eq!(
            wait(library.scan(root, ScanFilter::default()).unwrap()).discovered,
            3
        );
    }

    #[test]
    fn filename_inventory_counts_without_metadata_and_retry_keeps_sources() {
        let (data, library, root) = removal_fixture();
        fs::write(
            data.path().join("generated-source/.hidden.txt"),
            b"excluded",
        )
        .unwrap();
        let job = library.scan(root.clone(), ScanFilter::default()).unwrap();
        let deadline = Instant::now() + Duration::from_secs(10);
        while !library.scan_idle() {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        let detail = library.job_details(job.id.clone()).unwrap();
        assert_eq!(detail.job.total_files, Some(1));
        assert_eq!(detail.job.processed_files, Some(1));
        assert!(
            detail
                .entries
                .iter()
                .any(|entry| entry.kind == JobDetailKind::Skipped
                    && entry.path == ".hidden.txt"
                    && entry.message == "Hidden file excluded")
        );
        let retry = library.retry(job.id).unwrap();
        assert_ne!(retry.id, detail.job.id);
        while !library.scan_idle() {
            assert!(Instant::now() < deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(
            library.job_details(retry.id).unwrap().job.state,
            "completed"
        );
        assert_eq!(
            fs::read(data.path().join("generated-source/original.txt")).unwrap(),
            b"generated source retained"
        );
        library.cancel_all();
    }
    #[test]
    fn removal_stops_selected_scan_before_review_and_preserves_sources() {
        let (data, library, root) = removal_fixture();
        let (job, worker) = simulated_scan(&library, &root);
        let preview = library
            .prepare_maintenance(MaintenanceTarget::Library {
                root_id: root.clone(),
            })
            .unwrap();
        worker.join().unwrap();
        assert_eq!(store::job(&library.catalog, job).unwrap().state, "canceled");
        assert_eq!(preview.root_label.as_deref(), Some("Generated fixture"));
        assert!(library.root_exists(root.clone()).unwrap());
        assert!(!library.maintenance.load(Ordering::Acquire));
        assert!(library.scan_gate.try_start().is_ok());
        // A forged approval cannot stop a newly started scan. A real but stale
        // review may stop it, then must retain the library and require review.
        let (next, worker) = simulated_scan(&library, &root);
        assert!(library.apply_maintenance("invented".into()).is_err());
        assert!(
            !library
                .active
                .lock()
                .unwrap()
                .first()
                .unwrap()
                .cancel
                .load(Ordering::Relaxed)
        );
        assert_eq!(
            library.apply_maintenance(preview.id).unwrap_err().code,
            ErrorCode::Conflict
        );
        worker.join().unwrap();
        assert_eq!(
            store::job(&library.catalog, next).unwrap().state,
            "canceled"
        );
        assert!(library.root_exists(root).unwrap());
        assert_eq!(
            fs::read(data.path().join("generated-source/original.txt")).unwrap(),
            b"generated source retained"
        );
    }
    #[test]
    fn removal_retains_other_library_jobs_and_fails_closed_if_selected_work_does_not_stop() {
        let (data, library, root) = removal_fixture();
        let other = fixture_root(&library, &data.path().join("other-source"));
        let permit = library.scan_gate.try_start().unwrap();
        let cancel = permit.cancellation();
        let job = store::begin_job(&library.catalog, root.clone(), ScanFilter::default()).unwrap();
        library.active.lock().unwrap().push(ActiveScan {
            initial_preview: None,
            paused: Arc::new(super::super::job_control::PauseControl::default()),
            id: job.id,
            root_id: root.clone(),
            cancel: cancel.clone(),
        });
        assert_eq!(
            library
                .prepare_maintenance(MaintenanceTarget::Library {
                    root_id: other.clone()
                })
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        assert!(!cancel.load(Ordering::Relaxed));
        let guard = library.begin_maintenance().unwrap();
        assert!(
            matches!(library.maintenance_admission(&MaintenanceTarget::Library {root_id:root.clone()},Instant::now()),Err(error) if error.code==ErrorCode::Busy)
        );
        drop(guard);
        assert!(cancel.load(Ordering::Relaxed));
        assert!(library.root_exists(root).unwrap() && library.root_exists(other).unwrap());
        assert!(!library.maintenance.load(Ordering::Acquire));
        library.active.lock().unwrap().clear();
        drop(permit);
        assert!(library.scan_gate.try_start().is_ok());
    }

    #[test]
    fn gallery_records_recency_in_batch_and_rechecks_ownership_without_writes() {
        let (_data, library, root) = removal_fixture();
        let (asset_id, revision) = store::discover_batch(
            &library.catalog,
            root,
            "fixture".into(),
            vec![store::Discovery {
                relative: "generated.jpg".into(),
                revision: "a".repeat(64),
                native_file: "generated".into(),
                links: 1,
                bytes: 1,
                modified: None,
                born: None,
                detected: None,
                media: true,
                placeholder: false,
            }],
        )
        .unwrap()
        .remove(0);
        let key = ThumbnailKey {
            asset_id,
            revision,
            edge: 256,
        };
        for (edge, policy) in [(32, THUMBNAIL_POLICY), (256, CACHE_POLICIES[1])] {
            let hash = cache_hash(&key, edge, policy);
            let path = library.cache_path(&hash).unwrap();
            image::RgbImage::new(edge, edge).save(&path).unwrap();
            store::cache_add(
                &library.catalog,
                hash,
                key.asset_id.clone(),
                key.revision.clone(),
                edge,
                fs::metadata(path).unwrap().len() as i64,
            )
            .unwrap();
        }
        let changes = || library.catalog.call(|db| Ok(db.total_changes())).unwrap();
        let before = changes();
        let batch = library
            .cached_thumbnails(vec![key.clone()], "1".into())
            .unwrap();
        assert_eq!(batch[0].state, "ready");
        assert_eq!(batch[0].fallback_edge, Some(32));
        assert_eq!(changes(), before + 2);
        let bytes = library
            .cached_thumbnail(key.clone(), THUMBNAIL_POLICY)
            .unwrap();
        assert_eq!(image::load_from_memory(&bytes).unwrap().width(), 256);
        assert_eq!(changes(), before + 2);

        // The PNG is still on disk, but its index entry has been evicted.
        library
            .catalog
            .call(|db| {
                db.execute("DELETE FROM thumbnail_cache WHERE edge=256", [])?;
                Ok(())
            })
            .unwrap();
        assert_eq!(
            library
                .cached_thumbnail(key, THUMBNAIL_POLICY)
                .unwrap_err()
                .code,
            ErrorCode::Io
        );
    }

    #[test]
    #[cfg(windows)]
    fn windows_preview_publication_preserves_late_existing_cache_content() {
        let fixture = tempfile::tempdir().unwrap();
        let staged = fixture.path().join("owned-stage");
        let destination = fixture.path().join("owned-preview");
        fs::write(&staged, b"new preview").unwrap();
        fs::write(&destination, b"existing preview").unwrap();
        assert_eq!(
            publish_cache_noreplace(&staged, &destination)
                .unwrap_err()
                .code,
            ErrorCode::Conflict
        );
        assert_eq!(fs::read(&destination).unwrap(), b"existing preview");
        assert_eq!(fs::read(&staged).unwrap(), b"new preview");
        let fresh = fixture.path().join("fresh-preview");
        publish_cache_noreplace(&staged, &fresh).unwrap();
        assert_eq!(fs::read(fresh).unwrap(), b"new preview");
        assert_eq!(
            crate::domain::require_original_mutation().unwrap_err().code,
            ErrorCode::MutationUnavailable
        );
    }
    #[test]
    #[cfg(all(feature = "fixture-probes", target_os = "macos"))]
    fn cache_only_lookup_never_admits_or_cancels_source_work() {
        let data = tempfile::tempdir().unwrap();
        let catalog = Arc::new(Catalog::open(data.path().join("fixture.stillharbour")).unwrap());
        super::super::performance_probe::seed_catalog(&catalog, data.path(), 10_000).unwrap();
        // Explicit synthetic catalog observations, not an accessible source fixture.
        catalog
            .call(|db| {
                db.execute("UPDATE roots SET availability='online'", [])?;
                Ok(())
            })
            .unwrap();
        let library = Library::new(
            catalog,
            LibraryOptions {
                data_directory: data.path().to_owned(),
                workers: workers::WorkerPaths {
                    executable: data.path().join("must-not-start"),
                    exiftool: None,
                    working_directory: data.path().join("worker"),
                },
            },
        )
        .unwrap();
        let asset = library
            .query(AssetQuery::default(), None, 1)
            .unwrap()
            .assets
            .remove(0);
        let key = ThumbnailKey {
            asset_id: asset.id,
            revision: asset.revision,
            edge: 512,
        };
        library.thumbnails(vec![], "5".into()).unwrap();
        let cancel = library.thumbnails.state.lock().unwrap().cancel.clone();
        for generation in ["0", "999"] {
            let result = library
                .cached_thumbnails(vec![key.clone()], generation.into())
                .unwrap();
            assert_eq!(result[0].state, "pending");
        }
        let queue = library.thumbnails.state.lock().unwrap();
        assert_eq!(queue.generation, 5);
        assert!(queue.pending.is_empty() && queue.inflight.is_empty());
        assert!(!cancel.load(Ordering::Relaxed));
        drop(queue);
        assert!(library.thumbnails(vec![], "6".into()).is_ok());
        assert_eq!(
            library
                .cached_thumbnails(vec![key; 65], "7".into())
                .unwrap_err()
                .code,
            ErrorCode::InvalidInput
        );
    }
    #[test]
    fn removal_cancels_and_drains_queued_thumbnail_work_without_manual_jobs_actions() {
        let (data, library, root) = removal_fixture();
        let gate = library.thumbnail_job_gate.try_start().unwrap();
        let job = library.generate_thumbnails(root.clone()).unwrap();
        assert_eq!(
            library
                .prepare_maintenance(MaintenanceTarget::PreviewCache)
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        assert!(
            !library.thumbnail_jobs.lock().unwrap()[0]
                .cancel
                .load(Ordering::Relaxed)
        );
        library
            .prepare_maintenance(MaintenanceTarget::Library {
                root_id: root.clone(),
            })
            .unwrap();
        assert!(library.thumbnail_jobs.lock().unwrap().is_empty());
        assert_eq!(
            store::job(&library.catalog, job.id).unwrap().state,
            "canceled"
        );
        assert!(library.root_exists(root).unwrap());
        assert_eq!(
            fs::read(data.path().join("generated-source/original.txt")).unwrap(),
            b"generated source retained"
        );
        drop(gate);
    }
    #[test]
    fn scan_admission_blocks_maintenance_and_keeps_the_review_retryable() {
        let data = tempfile::tempdir().unwrap();
        let catalog = Arc::new(Catalog::open(data.path().join("fixture.stillharbour")).unwrap());
        let library = Library::new(
            catalog,
            LibraryOptions {
                data_directory: data.path().to_owned(),
                workers: workers::WorkerPaths {
                    executable: data.path().join("missing-worker"),
                    exiftool: None,
                    working_directory: data.path().join("worker"),
                },
            },
        )
        .unwrap();
        let unindexed = data.path().join("thumbnails/unindexed.png");
        std::fs::write(&unindexed, b"unindexed bytes preserved").unwrap();
        let preview = library
            .prepare_maintenance(MaintenanceTarget::PreviewCache)
            .unwrap();
        let permit = library.scan_gate.try_start().unwrap();
        assert_eq!(
            library
                .prepare_maintenance(MaintenanceTarget::PreviewCache)
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        assert_eq!(
            library
                .apply_maintenance(preview.id.clone())
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        drop(permit);
        #[cfg(any(unix, windows))]
        library.apply_maintenance(preview.id).unwrap();
        #[cfg(not(any(unix, windows)))]
        {
            let revision = store::revision(&library.catalog).unwrap();
            assert_eq!(
                library.apply_maintenance(preview.id).unwrap_err().code,
                ErrorCode::Unsupported
            );
            assert_eq!(store::revision(&library.catalog).unwrap(), revision);
            // Failure releases admission and allows an explicit new review;
            // unverified native cleanup must remain unavailable on retry.
            let next = library
                .prepare_maintenance(MaintenanceTarget::PreviewCache)
                .unwrap();
            assert_eq!(
                library.apply_maintenance(next.id).unwrap_err().code,
                ErrorCode::Unsupported
            );
        }
        assert_eq!(
            std::fs::read(unindexed).unwrap(),
            b"unindexed bytes preserved"
        );
    }
    #[test]
    #[cfg(all(feature = "fixture-probes", target_os = "macos"))]
    fn queued_thumbnail_jobs_coalesce_cancel_and_block_maintenance_without_latching_it() {
        let data = tempfile::tempdir().unwrap();
        let catalog = Arc::new(Catalog::open(data.path().join("fixture.stillharbour")).unwrap());
        let fixture =
            super::super::performance_probe::seed_catalog(&catalog, data.path(), 10_000).unwrap();
        let root = fixture["rootIds"][0].as_str().unwrap().to_owned();
        let library = Library::new(
            catalog,
            LibraryOptions {
                data_directory: data.path().to_owned(),
                workers: workers::WorkerPaths {
                    executable: data.path().join("missing-worker"),
                    exiftool: None,
                    working_directory: data.path().join("worker"),
                },
            },
        )
        .unwrap();
        let review = library
            .prepare_maintenance(MaintenanceTarget::PreviewCache)
            .unwrap();
        let gate = library.thumbnail_job_gate.try_start().unwrap();
        let job = library.generate_thumbnails(root.clone()).unwrap();
        assert_eq!(library.generate_thumbnails(root).unwrap().id, job.id);
        assert_eq!(
            library
                .prepare_maintenance(MaintenanceTarget::PreviewCache)
                .unwrap_err()
                .code,
            ErrorCode::Busy
        );
        assert_eq!(
            library.apply_maintenance(review.id).unwrap_err().code,
            ErrorCode::Busy
        );
        assert!(!library.maintenance.load(Ordering::Acquire));
        library.cancel(job.id.clone()).unwrap();
        let started = Instant::now();
        while !library.thumbnail_jobs.lock().unwrap().is_empty() {
            assert!(started.elapsed() < Duration::from_secs(5));
            std::thread::sleep(Duration::from_millis(20));
        }
        assert_eq!(
            store::job(&library.catalog, job.id).unwrap().state,
            "canceled"
        );
        drop(gate);
        assert!(
            library
                .prepare_maintenance(MaintenanceTarget::PreviewCache)
                .is_ok()
        );
    }
}
