import type { ScanJob } from '../bindings';

export function thumbnailProgress(job: ScanJob) {
  const total = job.discovered;
  const processed = Math.min(total, job.indexed + job.skipped + job.errors);
  return {
    total,
    processed,
    remaining: total - processed,
    percentage:
      job.state !== 'queued' && total > 0 ? Math.floor((processed / total) * 100) : undefined,
  };
}

const scanTitles: Record<string, string> = {
  queued: 'Scan queued',
  pause_requested: 'Pausing scan…',
  paused: 'Scan paused',
  cancel_requested: 'Stopping scan…',
  completed: 'Scan complete',
  partial: 'Scan finished with issues',
  canceled: 'Scan canceled',
  interrupted: 'Scan interrupted',
  failed: 'Scan failed',
};

const thumbnailTitles: Record<string, string> = {
  queued: 'Thumbnail generation queued',
  paused: 'Thumbnail generation paused',
  pause_requested: 'Pausing thumbnail generation…',
  cancel_requested: 'Stopping thumbnail generation…',
  completed: 'Thumbnails complete',
  partial: 'Thumbnails finished with unavailable items',
  canceled: 'Thumbnail generation canceled',
  interrupted: 'Thumbnail generation interrupted',
  failed: 'Thumbnail generation failed',
};

export function scanJobTitle(job: ScanJob) {
  if (job.kind === 'thumbnails') {
    if (job.state === 'running')
      return job.discovered > 0
        ? 'Preparing thumbnails'
        : 'Counting photos for preview preparation…';
    return thumbnailTitles[job.state] ?? 'Thumbnail generation not running';
  }
  if (job.state === 'running')
    return (job.totalFiles ?? 0) > 0 ? 'Indexing files' : 'Scanning · total files not yet known';
  return scanTitles[job.state] ?? 'Scan not running';
}
