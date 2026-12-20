import { Box, Text } from '@chakra-ui/react';
import { useId } from 'react';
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
  const counts =
    job.state === 'running' && percentage !== undefined
      ? `${processed.toLocaleString()} of ${total.toLocaleString()} · ${percentage}%`
      : null;
  const description = counts ? `${title} · ${counts}` : title;
  return (
    <Box className="job-progress" css={{ marginTop: '14px', '& .help': { margin: '7px 0 0' } }}>
      <Box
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
        aria-label={`${thumbnails ? 'Thumbnail' : 'Scan'} progress for ${label}`}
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
      <Text
        id={descriptionId}
        className="help"
        css={{ fontSize: '13px', color: '{colors.fg.muted}', lineHeight: '20px', margin: '8px 0' }}
        hidden={compact}
      >
        {showLibrary ? (
          <>
            <bdi>{label}</bdi>
            {counts && ` · ${counts}`}
          </>
        ) : (
          description
        )}
      </Text>
    </Box>
  );
}
