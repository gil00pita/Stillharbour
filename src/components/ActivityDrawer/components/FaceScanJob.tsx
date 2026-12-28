import { Box, Flex, Text } from '@chakra-ui/react';
import { Folder, Square } from 'lucide-react';
import { useId } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { JobCard } from '@/components/JobCard';
import { type FaceScanActivity, faceScanProgress } from '@/components/People';
import { ScanProgressTrack } from '@/components/ScanJobProgress';

const titles = {
  requesting: 'Preparing face scan',
  queued: 'Face scan queued',
  running: 'Scanning for faces',
  completed: 'Face scan completed',
  batch: 'Face scan batch completed',
  cancelled: 'Face scan cancelled',
  failed: 'Face scan failed',
};

export function FaceScanJob({ job }: { job: FaceScanActivity }) {
  const descriptionId = useId();
  const { value, description } = faceScanProgress(job.progress, job.offset);
  const running = job.state === 'running';
  const queued = job.state === 'queued';
  return (
    <JobCard
      label={`Face scan for ${job.scope}`}
      title={titles[job.state]}
      kind="faces"
      running={running}
      summary={
        <Box className="job-progress">
          {'cancel' in job && (
            <ScanProgressTrack
              moving={!queued && value === undefined}
              queued={queued}
              label="Face scan progress"
              descriptionId={descriptionId}
              description={running ? description : titles[job.state]}
              value={value}
            />
          )}
          <Flex align="center" gap="2" mt="2" color="fg.muted" overflowWrap="anywhere">
            <AppIcon icon={Folder} size={16} />
            <bdi>{job.scope}</bdi>
          </Flex>
          <Text id={descriptionId} mt="1">
            {queued
              ? 'Waiting for the file scan to finish.'
              : job.state === 'requesting'
                ? 'Checking scan availability…'
                : running || job.progress
                  ? description
                  : null}
          </Text>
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
