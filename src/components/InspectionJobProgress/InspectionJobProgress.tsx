import { Text } from '@chakra-ui/react';
import { JobCard } from '@/components/JobCard';
import { Button } from '@/components/Button';
import { useState } from 'react';
import type { InspectionJob } from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import { displayBytes } from '../../inspection/format';
export function InspectionJobProgress({
  job,
  onRefresh,
}: {
  job: InspectionJob;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = ['queued', 'running', 'cancel_requested'].includes(job.state);
  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await libraryData({ kind: 'inspection_cancel', job_id: job.id }, 'inspection_job');
      await onRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  const task = job.input.task.kind;
  const title = task === 'duplicates' ? 'Duplicate' : task === 'health' ? 'Integrity' : 'Storage';
  return (
    <JobCard
      kind="inspection"
      running={job.state === 'running'}
      label={`${task} inspection job`}
      title={`${title} inspection · ${job.state.replaceAll('_', ' ')}`}
      summary={
        <>
          <Text>{job.message}</Text>
          <Text color="fg.muted">
            {job.filesObserved} observed · {job.filesChecked} examined ·{' '}
            {displayBytes(job.bytesRead)} read · {job.issues} issues
          </Text>
          {active && job.state !== 'queued' && <progress aria-label="Inspection in progress" />}
          {error && <Text role="alert">{error}</Text>}
        </>
      }
    >
      {active && (
        <Button
          type="button"
          borderColor="border.control"
          disabled={busy || job.state === 'cancel_requested'}
          onClick={() => void cancel()}
        >
          {busy || job.state === 'cancel_requested' ? 'Stopping…' : 'Cancel inspection'}
        </Button>
      )}
      <Text>Open Duplicates, Integrity or Storage to review the retained scope and results.</Text>
    </JobCard>
  );
}
