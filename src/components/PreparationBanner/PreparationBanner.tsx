import { Flex, Grid, IconButton, Text, chakra } from '@chakra-ui/react';
import { CircleAlert, Pause, Play, Square } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { activeScanJob } from '../../utils/job-activity';
import { Button } from '@/components/Button';
import { useState } from 'react';
import type { LibraryRoot, LibraryStatus, ScanJob } from '../../bindings';
import { errorMessage, library } from '../../ipc';
import { ScanJobProgress } from '@/components/ScanJobProgress';
import { thumbnailProgress } from '../../library/jobProgress';

export function PreparationBanner({
  status,
  rootId,
  onRefresh,
  onShowIssues,
}: {
  status: LibraryStatus;
  rootId: string | null;
  onRefresh: () => Promise<void>;
  onShowIssues: (jobId: string) => void;
}) {
  const roots = status.roots.filter(
    (root) =>
      (!rootId || root.id === rootId) &&
      (root.preparingPreviews ||
        status.jobs.some((job) => job.rootId === root.id && activeScanJob(job))),
  );
  const jobs = status.jobs.filter(
    (job) => roots.some((root) => root.id === job.rootId) && activeScanJob(job),
  );
  const job =
    jobs.find((job) => job.kind !== 'thumbnails') ??
    jobs.find((job) => job.state === 'running') ??
    jobs[0];
  const root = roots.find((root) => root.id === job?.rootId) ?? roots[0];
  if (!root) return null;
  return (
    <PreparationStatus
      key={`${root.id}:${job?.id ?? 'paused'}`}
      root={root}
      job={job}
      otherRoots={roots.length - 1}
      pausedMessage={
        status.jobs.find(
          (item) => item.rootId === root.id && item.kind === 'thumbnails' && !activeScanJob(item),
        )?.message
      }
      onRefresh={onRefresh}
      onShowIssues={onShowIssues}
    />
  );
}

function PreparationStatus({
  root,
  job,
  otherRoots,
  pausedMessage,
  onRefresh,
  onShowIssues,
}: {
  root: LibraryRoot;
  job: ScanJob | undefined;
  otherRoots: number;
  pausedMessage: string | undefined;
  onRefresh: () => Promise<void>;
  onShowIssues: (jobId: string) => void;
}) {
  const [pending, setPending] = useState<'pause' | 'resume' | 'cancel' | null>(null);
  const [error, setError] = useState('');
  const thumbnails = job?.kind === 'thumbnails' ? thumbnailProgress(job) : null;
  const pausing = job?.state === 'pause_requested' || pending === 'pause';
  const stopping = job?.state === 'cancel_requested' || pending === 'cancel';
  const disabled = pending !== null || pausing || stopping;
  const pauseLabel = pausing ? 'Pausing…' : thumbnails ? 'Pause previews' : 'Pause scan';
  const stopLabel = stopping ? 'Stopping…' : 'Stop scan';
  const issueLabel =
    job &&
    `View ${job.errors.toLocaleString()} ${thumbnails ? 'thumbnail' : 'scan'} ${job.errors === 1 ? 'issue' : 'issues'} in Jobs`;
  async function act(kind: 'pause' | 'resume' | 'cancel') {
    if (disabled) return;
    setPending(kind);
    setError('');
    try {
      await library(
        job ? { kind, job_id: job.id } : { kind: 'generate_thumbnails', root_id: root.id },
      );
      try {
        await onRefresh();
      } catch (failure) {
        setError(`Request accepted. Could not refresh progress: ${errorMessage(failure)}`);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(null);
    }
  }
  return (
    <chakra.section
      className="preparation-banner"
      css={{
        flex: 'none',
        padding: '8px 16px',
        borderBottom: '1px solid {colors.border}',
        '& p': {
          margin: '4px 0 0',
          fontSize: '13px',
          color: '{colors.fg.muted}',
          overflowWrap: 'anywhere',
        },
        '& .job-progress': { margin: '0' },
      }}
      aria-label="Library preparation"
      title={`${root.label}${otherRoots > 0 ? ` · ${otherRoots} more folders in Jobs` : ''}`}
    >
      <Grid
        className="preparation-row"
        templateColumns="auto minmax(2rem, 1fr) auto"
        gap="3"
        alignItems="center"
      >
        <Text
          as="span"
          className="preparation-summary"
          css={{ fontSize: '13px', color: '{colors.fg.secondary}' }}
        >
          {job?.state === 'paused'
            ? 'Preparation paused'
            : !job
              ? 'Preview preparation paused'
              : thumbnails
                ? `${thumbnails.processed.toLocaleString()} previews processed`
                : `${job.discovered.toLocaleString()} files scanned`}
        </Text>
        {job ? <ScanJobProgress job={job} label={root.label} compact /> : <Text as="span" />}
        <Flex className="preparation-actions" gap="2" align="center">
          {job && job.errors > 0 && (
            <Button
              type="button"
              aria-label={issueLabel}
              title={issueLabel}
              onClick={() => onShowIssues(job.id)}
              px="2.5"
              gap="1.5"
              fontVariantNumeric="tabular-nums"
            >
              <AppIcon icon={CircleAlert} size={16} />
              {job.errors.toLocaleString()}
            </Button>
          )}
          {!job || job.state === 'paused' ? (
            <Button
              type="button"
              disabled={disabled}
              loading={pending === 'resume'}
              loadingText="Resuming…"
              onClick={() => void act('resume')}
            >
              <AppIcon icon={Play} filled size={14} />
              {job ? 'Resume job' : 'Resume previews'}
            </Button>
          ) : (
            <>
              {(!thumbnails || !stopping) && (
                <IconButton
                  type="button"
                  aria-label={pauseLabel}
                  title={pauseLabel}
                  boxSize="control"
                  disabled={disabled}
                  loading={pausing}
                  onClick={() => void act('pause')}
                >
                  <AppIcon icon={Pause} filled size={16} />
                </IconButton>
              )}
              {(!thumbnails || stopping) && (
                <IconButton
                  type="button"
                  aria-label={stopLabel}
                  title={stopLabel}
                  boxSize="control"
                  disabled={disabled}
                  loading={stopping}
                  onClick={() => void act('cancel')}
                >
                  <AppIcon icon={Square} filled size={15} />
                </IconButton>
              )}
            </>
          )}
        </Flex>
      </Grid>
      {thumbnails && thumbnails.processed > 0 && thumbnails.percentage !== undefined && (
        <Text className="preparation-detail">
          {thumbnails.percentage}% complete
          {job?.message.includes('remaining') ? ` · ${job.message}` : ''}
        </Text>
      )}
      {!job && pausedMessage && <Text className="preparation-detail">{pausedMessage}</Text>}
      {error && <Text role="alert">{error}</Text>}
    </chakra.section>
  );
}
