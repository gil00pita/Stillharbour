import { Box, Flex, Text } from '@chakra-ui/react';
import { Folder } from 'lucide-react';
import { useId } from 'react';
import { AppIcon } from '@/components/AppIcon';
import type { ScanJob } from '../../bindings';
import { scanJobTitle, thumbnailProgress } from '../../library/jobProgress';
import { activeScanJob } from '../../utils/job-activity';

export function ScanJobProgress({
  job,
  label,
  compact = false,
  showLibrary = false,
}: {
  job: ScanJob;
  label: string;
  compact?: boolean;
  showLibrary?: boolean;
}) {
  const descriptionId = useId();
  const thumbnails = job.kind === 'thumbnails';
  const queued = job.state === 'queued';
  const completed = job.state === 'completed';
  const showProgress = activeScanJob(job) || completed;
  const inventory = thumbnails ? thumbnailProgress(job) : null;
  const total = inventory?.total ?? job.totalFiles ?? 0;
  const processed = inventory?.processed ?? job.processedFiles ?? 0;
  const percentage =
    queued || total <= 0
      ? undefined
      : (inventory?.percentage ?? Math.min(99, Math.floor((processed / total) * 100)));
  const value = completed ? 100 : percentage;
  const moving = showProgress && !queued && job.state !== 'paused' && value === undefined;
  const title = scanJobTitle(job);
  const processedCount =
    job.state === 'running' && percentage !== undefined
      ? `${processed.toLocaleString()} of ${total.toLocaleString()}`
      : null;
  const description = processedCount ? `${title} · ${processedCount} · ${percentage}%` : title;
  return (
    <Box className="job-progress" mt={showLibrary ? '3' : '4'}>
      <ScanProgressTrack
        hidden={showLibrary && !showProgress}
        showProgress={showProgress}
        moving={moving}
        queued={queued}
        label={`${thumbnails ? 'Thumbnail' : 'Scan'} progress for ${label}`}
        descriptionId={descriptionId}
        description={description}
        value={value}
      />
      {showLibrary ? (
        <Flex
          id={descriptionId}
          className="help"
          align="center"
          wrap="wrap"
          columnGap="3"
          rowGap="1"
          mt={showProgress ? '3' : '0'}
          color="fg.secondary"
          lineHeight="control"
        >
          <Flex align="center" gap="2" minW="0" overflowWrap="anywhere">
            <AppIcon icon={Folder} size={16} />
            <bdi>{label}</bdi>
          </Flex>
          {processedCount !== null && (
            <Flex align="baseline" gap="3" ms="auto" fontVariantNumeric="tabular-nums">
              <span>{processedCount} processed</span>
              <Text as="span" fontSize="md" fontWeight="semibold" color="fg">
                {percentage}%
              </Text>
            </Flex>
          )}
        </Flex>
      ) : (
        <Text
          id={descriptionId}
          className="help"
          fontSize="sm"
          color="fg.muted"
          lineHeight="control"
          mt="2"
          mb="0"
          hidden={compact}
        >
          {description}
        </Text>
      )}
    </Box>
  );
}

export function ScanProgressTrack({
  hidden = false,
  showProgress = true,
  moving,
  queued = false,
  label,
  descriptionId,
  description,
  value,
}: {
  hidden?: boolean;
  showProgress?: boolean;
  moving: boolean;
  queued?: boolean;
  label: string;
  descriptionId: string;
  description: string;
  value: number | undefined;
}) {
  return (
    <Box
      hidden={hidden}
      className={`job-progress-track${moving ? ' is-active' : ''}`}
      css={{
        height: '6px',
        overflow: 'hidden',
        borderRadius: '4px',
        background: '{colors.border}',
        '&.is-active .job-progress-fill': {
          width: '32%',
          animation: 'scan-activity 1.8s ease-in-out infinite alternate',
        },
        '@media (prefers-reduced-motion: reduce)': {
          '&.is-active .job-progress-fill': { animation: 'none', transform: 'translateX(106%)' },
        },
      }}
      role={showProgress ? 'progressbar' : undefined}
      aria-hidden={showProgress ? undefined : true}
      aria-label={label}
      aria-describedby={descriptionId}
      aria-valuetext={description}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {showProgress && !queued && (
        <Text
          as="span"
          className="job-progress-fill"
          display="block"
          h="full"
          bg="brand.solid"
          style={moving ? undefined : { width: `${value ?? 0}%` }}
        />
      )}
    </Box>
  );
}
