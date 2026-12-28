import type { LibraryStatus, ScanJob } from '../bindings';
import { copyJobActive } from '../library/copyJobs';
import type { FaceScanActivity } from '@/components/People';

export function activeScanJob(job: ScanJob): boolean {
  return ['queued', 'running', 'cancel_requested', 'pause_requested', 'paused'].includes(job.state);
}

export function activeJobCount(
  status: LibraryStatus | null,
  faceScan: FaceScanActivity | null,
): number {
  if (!status) return 0;
  return (
    status.jobs.filter(activeScanJob).length +
    Number(faceScan !== null && 'cancel' in faceScan) +
    Number(status.playbackJob?.state === 'preparing') +
    (status.copyJobs ?? []).filter(copyJobActive).length +
    (status.originalJobs ?? []).filter((job) => job.state === 'queued' || job.state === 'running')
      .length +
    (status.inspectionJobs ?? []).filter((job) =>
      ['queued', 'running', 'cancel_requested'].includes(job.state),
    ).length
  );
}

export function currentJobOrder(state: string) {
  if (state === 'running') return 0;
  if (state === 'queued') return 3;
  if (state === 'paused') return 2;
  return 1; // Waiting for a pause or cancellation boundary.
}
