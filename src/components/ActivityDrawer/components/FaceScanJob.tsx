import { Box, Flex, Text } from '@chakra-ui/react';
import { Folder, Square } from 'lucide-react';
import type { ActivityState } from '@/bindings';
import { useId, type ReactNode } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { JobCard } from '@/components/JobCard';
import { type FaceScanActivity, faceScanProgress } from '@/components/People';
import { ScanProgressTrack } from '@/components/ScanJobProgress';

const titles = {
  paused: 'Face scan paused',
  pause_requested: 'Pausing face scan…',
  requesting: 'Preparing face scan',
  queued: 'Face scan queued',
  running: 'Scanning for faces',
  completed: 'Face scan completed',
  batch: 'Face scan batch completed',
  cancelled: 'Face scan cancelled',
  failed: 'Face scan failed',
};

export function FaceScanJob({
  job,
  queueState,
  controls,
}: {
  job: FaceScanActivity;
  queueState?: ActivityState | undefined;
  controls?: ReactNode;
}) {
  const state = queueState ?? job.state;
  const descriptionId = useId();
  const { value, description } = faceScanProgress(job.progress, job.offset);
  const running = state === 'running';
  const queued = state === 'queued';
  return (
    <JobCard
      label={`Face scan for ${job.scope}`}
      title={titles[state]}
      kind="faces"
      running={running}
      summary={
        <Box className="job-progress">
          {'cancel' in job && (
            <ScanProgressTrack
              moving={running && value === undefined}
              queued={queued}
              label="Face scan progress"
              descriptionId={descriptionId}
              description={running ? description : titles[state]}
              value={value}
            />
          )}
          <Flex align="center" gap="2" mt="2" color="fg.muted" overflowWrap="anywhere">
            <AppIcon icon={Folder} size={16} />
            <bdi>{job.scope}</bdi>
          </Flex>
          <Text id={descriptionId} mt="1">
            {queued
              ? 'Waiting for its turn in Activity.'
              : job.state === 'requesting'
                ? 'Checking scan availability…'
                : running || job.progress
                  ? description
                  : null}
          </Text>
          {controls}
          {job.state === 'failed' && (
            <Text role="alert" color="danger.fg">
              {job.error}
            </Text>
          )}
          {job.state === 'batch' && <Text>Start the next batch in People.</Text>}
        </Box>
      }
    >
      <Flex gap="2" direction="column" align="start">
        <Text>
          Open People to review matches. Only confirmed names and face positions are saved.
        </Text>
        {job.progress?.issue && <Text>{job.progress.issue}</Text>}
        {!!job.progress?.omitted && <Text>{job.progress.omitted} faces omitted</Text>}
        {'cancel' in job && (
          <Button type="button" onClick={job.cancel}>
            <AppIcon icon={Square} size={15} /> Cancel face scan
          </Button>
        )}
      </Flex>
    </JobCard>
  );
}
