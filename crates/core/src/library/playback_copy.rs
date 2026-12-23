//! Diagnose a failed original. Only the isolated fixture build can create
//! a compatibility copy. A session owns at most one job and one in-memory MP4.
use super::*;
use PlaybackStage::*;

pub(super) const POLICY: &str = "compatibility-mp4-v1";

#[cfg(feature = "ffmpeg-probe")]
pub(super) struct SessionCopy {
    status: PlaybackStatus,
    cancel: Arc<AtomicBool>,
    bytes: Option<Arc<[u8]>>,
}

impl Library {
    pub(super) fn playback_job(&self) -> Result<Option<PlaybackStatus>> {
        #[cfg(feature = "ffmpeg-probe")]
        return Ok(self
            .playback_copy
            .lock()
            .map_err(|_| lock_error())?
            .as_ref()
            .map(|job| job.status.clone()));
        #[cfg(not(feature = "ffmpeg-probe"))]
        Ok(None)
    }

    pub fn playback_status(&self, id: &str, revision: &str) -> Result<PlaybackStatus> {
        let status = |state, message: &str| PlaybackStatus {
            asset_id: id.into(),
            revision: revision.into(),
            state,
            message: message.into(),
            job_id: None,
            policy: None,
        };
        #[cfg(not(feature = "ffmpeg-probe"))]
        let check = self
            .video_chunk(id, revision, playback::VIDEO_PLAYBACK_POLICY, None, true)
            .map(|c| c.total);
        #[cfg(feature = "ffmpeg-probe")]
        let check = self.with_video_source(id, revision, true, &self.maintenance, |f, _| {
            Ok(f.metadata()?.len())
        });
        let size = match check {
            Ok(n) => n,
            Err(e)
                if matches!(
                    e.code,
                    ErrorCode::Busy | ErrorCode::InvalidInput | ErrorCode::Catalog
                ) =>
            {
                return Err(e);
            }
            Err(_) => {
                return Ok(status(
                    Unavailable,
                    "Video unavailable. Reconnect the drive or rescan the folder.",
                ));
            }
        };
        if !cfg!(feature = "ffmpeg-probe") {
            return Ok(status(
                Unsupported,
                "The original is available, but this player can’t decode it.",
            ));
        }
        if size > crate::media::MAX_INPUT_BYTES {
            return Ok(status(
                Unsupported,
                "This video exceeds the 32 MiB playback copy limit.",
            ));
        }
        if let Some(job) = self.playback_job()? {
            if job.asset_id == id && job.revision == revision {
                return Ok(job);
            }
            if job.state == Preparing {
                return Ok(status(
                    Unsupported,
                    "Another playback copy is being prepared. Check Activity for progress.",
                ));
            }
        }
        Ok(status(
            CanPrepare,
            "Try a temporary playback copy for clips up to 2 minutes. The original stays unchanged.",
        ))
    }

    #[cfg(not(feature = "ffmpeg-probe"))]
    pub fn prepare_playback(&self, _id: &str, _revision: &str) -> Result<PlaybackStatus> {
        Err(AppError::new(
            ErrorCode::Unsupported,
            "Playback copies are unavailable in this build.",
        ))
    }
    #[cfg(not(feature = "ffmpeg-probe"))]
    pub fn cancel_playback(&self, _job_id: &str) -> Result<PlaybackStatus> {
        Err(AppError::new(
            ErrorCode::Unsupported,
            "Playback copies are unavailable in this build.",
        ))
    }
}

#[cfg(feature = "ffmpeg-probe")]
impl Library {
    pub(super) fn playback_bytes(&self, id: &str, revision: &str) -> Result<Arc<[u8]>> {
        self.playback_copy
            .lock()
            .map_err(|_| lock_error())?
            .as_ref()
            .filter(|job| {
                job.status.asset_id == id
                    && job.status.revision == revision
                    && job.status.policy.as_deref() == Some(POLICY)
                    && job.status.state == Ready
            })
            .and_then(|job| job.bytes.clone())
            .ok_or_else(|| invalid("This playback copy is unavailable."))
    }

    pub(super) fn drop_playback_copy(&self) {
        if let Ok(mut current) = self.playback_copy.lock()
            && let Some(job) = current.take()
        {
            job.cancel.store(true, Ordering::Release);
        }
    }

    pub fn cancel_playback(&self, job_id: &str) -> Result<PlaybackStatus> {
        let current = self.playback_copy.lock().map_err(|_| lock_error())?;
        let job = current
            .as_ref()
            .filter(|j| j.status.job_id.as_deref() == Some(job_id))
            .ok_or_else(|| invalid("This playback job is no longer available."))?;
        if job.status.state == Preparing {
            job.cancel.store(true, Ordering::Release);
        }
        Ok(job.status.clone())
    }

    pub fn prepare_playback(self: &Arc<Self>, id: &str, revision: &str) -> Result<PlaybackStatus> {
        self.ensure_work_admission()?;
        let mut status = self.playback_status(id, revision)?;
        if !matches!(status.state, CanPrepare | Failed | Canceled) {
            return Ok(status);
        }
        let mut current = self.playback_copy.lock().map_err(|_| lock_error())?;
        if let Some(job) = current.as_ref()
            && job.status.state == Preparing
        {
            return Err(AppError::new(
                ErrorCode::Busy,
                "A playback copy is already in progress.",
            ));
        }
        self.ensure_work_admission()?;
        let cancel = Arc::new(AtomicBool::new(false));
        status.job_id = Some(uuid::Uuid::new_v4().to_string());
        status.state = Preparing;
        status.message = "Preparing a temporary playback copy…".into();
        let owner = self.clone();
        let request = status.clone();
        let stop = cancel.clone();
        std::thread::Builder::new().name("playback-copy".into()).spawn(move || {
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                owner.with_video_source(&request.asset_id, &request.revision, true, &stop, |file, _| {
                    owner.ensure_work_admission()?;
                    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
                    runtime.block_on(workers::playback_copy(&owner.options.workers, file.try_clone()?, stop.clone()))
                })
            })).unwrap_or_else(|_| Err(AppError::new(ErrorCode::WorkerFailed, "Playback preparation failed.")));
            if let Ok(mut slot) = owner.playback_copy.lock() && let Some(job) = slot.as_mut()
                && job.status.job_id == request.job_id {
                let (state, message) = if stop.load(Ordering::Acquire) {
                    (Canceled, "Playback copy canceled.")
                } else {
                    match result {
                        Ok(bytes) => {
                            job.bytes = Some(bytes.into());
                            job.status.policy = Some(POLICY.into());
                            (Ready, "Temporary playback copy ready.")
                        }
                        Err(e) if matches!(e.code, ErrorCode::WorkerTimeout) => (Failed, "Playback preparation timed out."),
                        Err(_) => (Failed, "Couldn’t prepare this video within the playback limits. The original is unchanged."),
                    }
                };
                job.status.state = state;
                job.status.message = message.into();
            }
        })?;
        *current = Some(SessionCopy {
            status: status.clone(),
            cancel,
            bytes: None,
        });
        Ok(status)
    }
}
