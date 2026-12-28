import type { ReactNode } from 'react';
import { Box, Flex, Grid, IconButton, Text, chakra } from '@chakra-ui/react';
import { ChevronDown, ChevronUp, CircleAlert, Pause, Play, Square } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { activeScanJob, currentJobOrder } from '../../utils/job-activity';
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
  const [expanded, setExpanded] = useState(false);
  const roots = status.roots.filter((root) => !rootId || root.id === rootId);
  const items: { root: LibraryRoot; job: ScanJob | undefined }[] = [];
  for (const root of roots) {
    const jobs = status.jobs.filter((job) => job.rootId === root.id && activeScanJob(job));
    for (const job of jobs) {
      const entry = status.activityQueue?.find((item) => item.id === job.id);
      items.push({
        root,
        job: entry && job.state !== 'cancel_requested' ? { ...job, state: entry.state } : job,
      });
    }
    if (!jobs.length && root.preparingPreviews) items.push({ root, job: undefined });
  }
  if (!items.length) return null;
  items.sort(
    (a, b) =>
      currentJobOrder(a.job?.state ?? 'paused') - currentJobOrder(b.job?.state ?? 'paused') ||
      Number(a.job?.kind === 'thumbnails') - Number(b.job?.kind === 'thumbnails'),
  );
  return (
    <Box flexShrink="0" maxH="min(40vh, 20rem)" overflowY="auto">
      {(expanded ? items : items.slice(0, 1)).map(({ root, job }) => (
        <PreparationStatus
          key={`${root.id}:${job?.id ?? 'paused'}`}
          root={root}
          job={job}
          showLabel={roots.length > 1}
          pausedMessage={
            !job
              ? status.jobs.find((item) => item.rootId === root.id && item.kind === 'thumbnails')
                  ?.message
              : undefined
          }
          onRefresh={onRefresh}
          onShowIssues={onShowIssues}
        />
      ))}
      {items.length > 1 && (
        <Button
          bg="transparent"
          ms="2"
          my="1"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <AppIcon icon={expanded ? ChevronUp : ChevronDown} size={14} />
          {expanded ? 'Show less' : `Show all ${items.length} tasks`}
        </Button>
      )}
    </Box>
  );
}

function PreparationStatus({
  root,
  job,
  showLabel,
  pausedMessage,
  onRefresh,
  onShowIssues,
}: {
  root: LibraryRoot;
  job: ScanJob | undefined;
  showLabel: boolean;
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
  const stopLabel = stopping ? 'Stopping…' : thumbnails ? 'Cancel thumbnails' : 'Stop scan';
  const issueLabel =
    job &&
    `View ${job.errors.toLocaleString()} ${thumbnails ? 'thumbnail' : 'scan'} ${job.errors === 1 ? 'issue' : 'issues'} in Activity`;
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
    <ScanBanner
      label="Library preparation"
      title={root.label}
      heading={
        showLabel && (
          <Text fontWeight="medium" truncate>
            {root.label}
          </Text>
        )
      }
      summary={
        job?.state === 'queued'
          ? thumbnails
            ? 'Previews queued'
            : 'Scan queued'
          : job?.state === 'paused'
            ? 'Preparation paused'
            : !job
              ? 'Preview preparation paused'
              : thumbnails
                ? `${thumbnails.processed.toLocaleString()} previews processed`
                : `${job.discovered.toLocaleString()} files scanned`
      }
      progress={job ? <ScanJobProgress job={job} label={root.label} compact /> : <Text as="span" />}
      actions={
        <>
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
            !stopping && (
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
            )
          )}
          {job && (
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
      }
    >
      {job?.state === 'running' && !thumbnails && job.totalFiles && job.totalFiles > 0 ? (
        <Text className="preparation-detail">
          {job.processedFiles?.toLocaleString() ?? '0'} of {job.totalFiles.toLocaleString()}{' '}
          processed · {job.message}
        </Text>
      ) : null}
      {job?.state === 'running' &&
        thumbnails &&
        thumbnails.processed > 0 &&
        thumbnails.percentage !== undefined && (
          <Text className="preparation-detail">
            {thumbnails.percentage}% complete
            {job?.message.includes('remaining') ? ` · ${job.message}` : ''}
          </Text>
        )}
      {!job && pausedMessage && <Text className="preparation-detail">{pausedMessage}</Text>}
      {error && <Text role="alert">{error}</Text>}
    </ScanBanner>
  );
}

export function ScanBanner({
  label,
  title,
  heading,
  summary,
  progress,
  actions,
  children,
}: {
  label: string;
  title?: string;
  heading?: ReactNode;
  summary: string;
  progress: ReactNode;
  actions: ReactNode;
  children?: ReactNode;
}) {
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
      aria-label={label}
      title={title}
    >
      {heading}
      <Grid
        className="preparation-row"
        templateColumns="minmax(0, auto) minmax(2rem, 1fr) auto"
        css={{
          '@media (max-width: 600px)': {
            gridTemplateColumns: 'minmax(0, 1fr) auto',
            '& .job-progress': { gridColumn: '1 / -1', gridRow: '2' },
          },
        }}
        gap="3"
        alignItems="center"
      >
        <Text
          as="span"
          className="preparation-summary"
          css={{ fontSize: '13px', color: '{colors.fg.secondary}' }}
        >
          {summary}
        </Text>
        {progress}
        <Flex className="preparation-actions" gap="2" align="center">
          {actions}
        </Flex>
      </Grid>
      {children}
    </chakra.section>
  );
}
