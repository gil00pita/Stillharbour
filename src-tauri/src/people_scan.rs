use stillharbour_core::{
    domain::{AppError, ErrorCode, Result},
    library::model::PeopleCheckpoint,
};

/// Owned by the open catalog, outside the WebView. Writes append only the
/// current photo's detections so a long scan never resends the whole batch.
#[derive(Default)]
pub struct Scan(Option<Box<PeopleCheckpoint>>);

impl Scan {
    pub fn snapshot(&self) -> Option<Box<PeopleCheckpoint>> {
        self.0.clone()
    }

    pub fn update(&mut self, checkpoint: Option<Box<PeopleCheckpoint>>) -> Result<()> {
        let Some(mut next) = checkpoint else {
            self.0 = None;
            return Ok(());
        };
        if next.root_id.as_ref().is_some_and(|id| id.len() > 128)
            || next.cursor.as_ref().is_some_and(|value| value.len() > 8192)
            || next.processed.len() > 32
            || next.processed.iter().any(|id| id.len() > 128)
            || next.detections.len() > 16
            || next.detections.iter().any(|face| {
                face.id.len() > 128
                    || face.revision.len() > 512
                    || face.group >= 5000
                    || face.region.iter().any(|v| !v.is_finite() || v.abs() > 2.0)
                    || face.region[2] <= 0.0
                    || face.region[3] <= 0.0
            })
        {
            return Err(AppError::new(
                ErrorCode::InvalidInput,
                "Invalid face scan checkpoint.",
            ));
        }
        let previous = self.0.as_mut();
        if next.checked != previous.as_ref().map_or(1, |p| p.checked.saturating_add(1))
            || previous.as_ref().is_some_and(|p| {
                p.root_id != next.root_id
                    || p.offset != next.offset
                    || p.detections.len() + next.detections.len() > 5000
            })
        {
            return Err(AppError::new(ErrorCode::Conflict, "The face scan changed."));
        }
        if let Some(previous) = previous {
            previous.detections.append(&mut next.detections);
            next.detections = std::mem::take(&mut previous.detections);
        }
        self.0 = Some(next);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use stillharbour_core::library::model::PeopleDetection;

    fn step(checked: u32) -> Box<PeopleCheckpoint> {
        Box::new(PeopleCheckpoint {
            root_id: None,
            cursor: None,
            processed: vec![checked.to_string()],
            offset: 0,
            checked,
            total: 3,
            scanned: checked,
            skipped: 0,
            omitted: 0,
            detections: vec![PeopleDetection {
                id: checked.to_string(),
                revision: "revision".into(),
                rotation_version: 0,
                group: 0,
                region: [0.2, 0.3, 0.4, 0.4],
            }],
        })
    }

    #[test]
    fn keeps_only_valid_sequential_detections_until_cleared() {
        let mut scan = Scan::default();
        scan.update(Some(step(1))).unwrap();
        assert!(scan.update(Some(step(1))).is_err());
        let mut oversized = step(2);
        oversized.processed.resize(33, String::new());
        assert!(scan.update(Some(oversized)).is_err());
        scan.update(Some(step(2))).unwrap();
        assert_eq!(scan.snapshot().unwrap().detections.len(), 2);
        scan.update(None).unwrap();
        assert!(scan.snapshot().is_none());
        assert!(scan.update(Some(step(3))).is_err());
    }
}
