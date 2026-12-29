import { folderDisplayPath } from '@/utils/folder-display-path';
import {
  Ban,
  X,
  CircleAlert,
  CirclePause,
  Clock3,
  Pause,
  Play,
  RotateCw,
  SkipForward,
  Square,
} from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { JobCard } from '@/components/JobCard';
import {
  IconButton,
  Box,
  Flex,
  Heading,
  List,
  Portal,
  Text,
  VisuallyHidden,
  chakra,
} from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { JobDetail, JobDetailKind, LibraryStatus, ScanJob } from '../../bindings';
import { errorMessage, library, libraryData } from '../../ipc';
import { ScanJobProgress } from '@/components/ScanJobProgress';
import { scanJobTitle } from '../../library/jobProgress';
import { LibraryChanges } from '@/components/LibraryChanges';
import { CopyJobProgress, CopyIoControls } from '@/components/CopyJobProgress';
import { copyJobActive } from '../../library/copyJobs';
import { RetainedCopyInspection } from '@/components/RetainedCopyInspection';
import { ReopenPreparedCopy } from '@/components/VerifiedCopyWorkflow';
import { OriginalJobProgress } from '@/components/OriginalJobProgress';
import { OriginalHistoryReview } from '@/components/OriginalHistoryReview';
import { InspectionJobProgress } from '@/components/InspectionJobProgress';
import { useFaceScanActivity } from '@/components/People';
import { QueueControls } from './components/QueueControls';
import { FaceScanJob } from './components/FaceScanJob';

import { activeJobCount, activeScanJob, currentJobOrder } from '../../utils/job-activity';

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

function activityDay(date: Date, today: Date) {
  if (date.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  return date.toDateString() === yesterday.toDateString() ? 'Yesterday' : dayFormat.format(date);
}

export function ActivityDrawer({
  onClose,
  initialIssueJobId = null,
  setupTasks,
  status,
  onRefresh,
}: {
  onClose: () => void;
  initialIssueJobId?: string | null;
  setupTasks?: ReactNode;
  status: LibraryStatus | null;
  onRefresh: () => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [issueJobId, setIssueJobId] = useState(initialIssueJobId);
  const [retryId, setRetryId] = useState<string | null>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => element?.close();
  }, []);
  const active = status?.jobs.filter(activeScanJob) ?? [];
  const recent = status?.jobs.filter((job) => !activeScanJob(job)) ?? [];
  const copyJobs = status?.copyJobs ?? [];
  const activeCopies = copyJobs.filter(copyJobActive);
  const originalJobs = status?.originalJobs ?? [];
  const inspections = status?.inspectionJobs ?? [];
  const playback = status?.playbackJob;
  const preparing = playback?.state === 'preparing';
  const [cancelError, setCancelError] = useState('');
  const [canceling, setCanceling] = useState(false);
  async function cancelPlayback(jobId: string) {
    setCanceling(true);
    setCancelError('');
    try {
      await libraryData({ kind: 'cancel_playback', job_id: jobId }, 'playback');
      await onRefresh();
    } catch (error) {
      setCancelError(errorMessage(error));
    } finally {
      setCanceling(false);
    }
  }
  const playbackCard = playback && (
    <JobCard
      key={`playback-${playback.jobId}`}
      kind="playback"
      running={preparing}
      label="Temporary playback copy"
      title="Video playback"
      summary={<Text role="status">{playback.message}</Text>}
    >
      <Flex align="center" justify="space-between" gap="3" wrap="wrap">
        <Text color="fg.muted">
          Only the latest copy is kept in memory. The original stays unchanged.
        </Text>
        {preparing && playback.jobId && (
          <Button
            type="button"
            variant="outline"
            disabled={canceling}
            onClick={() => playback.jobId && void cancelPlayback(playback.jobId)}
          >
            <AppIcon icon={Square} size={15} />
            Cancel preparation
          </Button>
        )}
        {preparing && cancelError && <Text role="alert">{cancelError}</Text>}
      </Flex>
    </JobCard>
  );
  const faceScan = useFaceScanActivity();
  const activeCount = activeJobCount(status, faceScan);
  const queue = status?.activityQueue ?? [];
  const waiting = queue.filter(({ state }) => state === 'queued' || state === 'paused');
  const faceEntry = queue.find((entry) => entry.id.startsWith('faces:'));
  function controls(id: string, state: string) {
    const entry = queue.find((item) => item.id === id);
    if (!entry || state === 'cancel_requested') return null;
    return <QueueControls entry={entry} waiting={waiting} onRefresh={onRefresh} />;
  }
  const faceCard = faceScan && (
    <FaceScanJob
      key={`faces-${faceScan.startedAt}`}
      job={faceScan}
      queueState={'cancel' in faceScan ? faceEntry?.state : undefined}
      controls={'cancel' in faceScan && faceEntry && controls(faceEntry.id, faceScan.state)}
    />
  );
  const scanCard = (job: ScanJob) => (
    <JobEntry
      key={`scan-${job.id}`}
      job={
        activeScanJob(job) && job.state !== 'cancel_requested'
          ? { ...job, state: queue.find((entry) => entry.id === job.id)?.state ?? job.state }
          : job
      }
      controls={activeScanJob(job) && controls(job.id, job.state)}
      showIssues={job.id === issueJobId}
      onCloseIssues={() => setIssueJobId(null)}
      label={status?.roots.find((root) => root.id === job.rootId)?.label ?? 'Library'}
      onRefresh={onRefresh}
      onRetried={(id) => {
        setRetryId(id);
        setIssueJobId(null);
        if (body.current) body.current.scrollTop = 0;
        heading.current?.focus();
      }}
    />
  );
  // Sort a new list, keeping the backend order for ties and the same card
  // keys through queue handoffs.
  const currentCards = [
    ...(faceScan && 'cancel' in faceScan
      ? [{ id: faceEntry?.id, state: faceScan.state, card: faceCard }]
      : []),
    ...(preparing ? [{ state: 'running', card: playbackCard }] : []),
    ...active.map((job) => ({ id: job.id, state: job.state, card: scanCard(job) })),
    ...activeCopies.map((job) => ({
      state: job.state,
      card: <CopyJobProgress collapsible key={`copy-${job.id}`} job={job} onRefresh={onRefresh} />,
    })),
    ...inspections
      .filter((job) => ['queued', 'running', 'cancel_requested'].includes(job.state))
      .map((job) => ({
        id: job.id,
        state: job.state,
        card: (
          <InspectionJobProgress
            key={`inspection-${job.id}`}
            job={job}
            onRefresh={onRefresh}
            queueState={queue.find((item) => item.id === job.id)?.state}
            controls={controls(job.id, job.state)}
          />
        ),
      })),
    ...originalJobs
      .filter((job) => ['queued', 'running'].includes(job.state))
      .map((job) => ({
        state: job.state,
        card: <OriginalJobProgress collapsible key={`original-${job.id}`} job={job} />,
      })),
  ].sort((left, right) => {
    function order(item: { state: string; id?: string | undefined }) {
      const position = waiting.findIndex((entry) => entry.id === item.id);
      if (position >= 0) return 4 + position;
      return currentJobOrder(item.state);
    }
    return order(left) - order(right);
  });
  const history = [
    ...(faceScan && faceCard && !('cancel' in faceScan)
      ? [{ startedAt: faceScan.startedAt, card: faceCard }]
      : []),
    ...recent.map((job) => ({ startedAt: job.startedAt, card: scanCard(job) })),
    ...copyJobs
      .filter((job) => !copyJobActive(job))
      .map((job) => ({
        startedAt: job.startedAt,
        card: (
          <CopyJobProgress key={`copy-${job.id}`} collapsible job={job} onRefresh={onRefresh}>
            {job.action === 'prepare_names' && !job.readyReviewId && (
              <ReopenPreparedCopy job={job} />
            )}
            {(job.action === 'copy_files' || job.readyReviewId) && (
              <RetainedCopyInspection job={job} onRefresh={onRefresh} />
            )}
          </CopyJobProgress>
        ),
      })),
    ...inspections
      .filter((job) => !['queued', 'running', 'cancel_requested'].includes(job.state))
      .map((job) => ({
        startedAt: job.startedAt,
        card: (
          <InspectionJobProgress key={`inspection-${job.id}`} job={job} onRefresh={onRefresh} />
        ),
      })),
    ...originalJobs
      .filter((job) => !['queued', 'running'].includes(job.state))
      .map((job) => ({
        startedAt: job.startedAt,
        card: (
          <OriginalJobProgress key={`original-${job.id}`} job={job} collapsible>
            <OriginalHistoryReview job={job} />
          </OriginalJobProgress>
        ),
      })),
  ]
    .map(({ startedAt, card }) => ({ time: Date.parse(startedAt), card }))
    .sort(
      (a, b) =>
        (Number.isFinite(b.time) ? b.time : -Infinity) -
        (Number.isFinite(a.time) ? a.time : -Infinity),
    );

  const today = new Date();
  const timeline: ReactNode[] = [];
  if (activeCount) {
    timeline.push(
      <Heading key="active" as="h2" unstyled mb="3">
        {queue.length ? 'Activity queue' : 'In progress'} ({activeCount})
      </Heading>,
    );
    for (const { card } of currentCards) timeline.push(card);
    if (activeCopies.some((job) => job.action === 'copy_files'))
      timeline.push(<CopyIoControls key="io" />);
  }
  let lastDay = '';
  for (const { time, card } of history) {
    const day = Number.isFinite(time) ? activityDay(new Date(time), today) : 'Earlier';
    if (day !== lastDay) {
      timeline.push(
        <Heading key={day} as="h2" unstyled mb="3" mt={timeline.length ? '5' : '0'}>
          {day}
        </Heading>,
      );
      lastDay = day;
    }
    if (Number.isFinite(time))
      timeline.push(
        <Text key={`time-${card.key}`} fontSize="xs" color="fg.muted" mb="1">
          Started {timeFormat.format(time)}
        </Text>,
      );
    timeline.push(card);
  }
  if (playback && !preparing) {
    timeline.push(
      <Heading key="playback-heading" as="h2" unstyled my="3">
        Latest playback
      </Heading>,
      playbackCard,
    );
  }
  return (
    <Portal>
      <chakra.dialog
        ref={dialog}
        className="activity-drawer"
        aria-labelledby={id}
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        onClick={(event) => {
          if (
            event.target === event.currentTarget &&
            event.clientX < event.currentTarget.getBoundingClientRect().left
          )
            onClose();
        }}
        css={{
          position: 'fixed',
          inset: '0 0 0 auto',
          m: '0',
          p: '0',
          width: 'min(32rem, 100vw)',
          height: '100dvh',
          overflow: 'hidden',
          maxHeight: 'none',
          maxWidth: 'none',
          border: '0',
          borderLeft: '1px solid {colors.border}',
          bg: 'bg.panel',
          color: 'fg',
          '&[open]': { display: 'flex', flexDirection: 'column' },
          '&::backdrop': { background: 'blackAlpha.300' },
          '& p, & li': { overflowWrap: 'anywhere' },
          '& .activity-feed > h2': {
            fontSize: 'md',
            fontWeight: 'semibold',
            letterSpacing: 'normal',
            lineHeight: 'short',
            mb: '3',
          },
          '& .job-row': { p: '3', mb: '3' },
          '& .job-row .job-counts': { mt: '2' },
          '& .job-row .job-progress': { mt: '2' },
          '& .job-row .job-progress .help': { mt: '1' },
        }}
      >
        <Flex
          align="center"
          justify="space-between"
          px="5"
          py="3"
          borderBottom="1px solid {colors.border}"
        >
          <Heading
            as="h1"
            unstyled
            fontSize="lg"
            _focusVisible={{ outline: '2px solid {colors.brand.solid}', outlineOffset: '3px' }}
            id={id}
            ref={heading}
            tabIndex={-1}
          >
            Activity
          </Heading>
          <IconButton
            aria-label="Close activity"
            boxSize="control"
            bg="transparent"
            color="fg"
            border="0"
            _hover={{ bg: 'bg.hover' }}
            title="Close activity"
            onClick={onClose}
          >
            <AppIcon icon={X} />
          </IconButton>
        </Flex>
        <Box
          ref={body}
          className="activity-feed"
          position="relative"
          overflowY="auto"
          minH="0"
          p="4"
          flex="1"
        >
          {!status ? (
            <Text role="status">Connecting to activity…</Text>
          ) : (
            <>
              {issueJobId && !status.jobs.some((job) => job.id === issueJobId) && (
                <Text role="status">This task is no longer in recent activity.</Text>
              )}
              {retryId && (
                <Text role="status" mb="3">
                  {recent.some((job) => job.id === retryId)
                    ? 'The retry has finished.'
                    : 'Retry accepted.'}
                </Text>
              )}
              {setupTasks}
              {!setupTasks && !timeline.length && (
                <Text color="fg.muted" my="4">
                  No recent activity.
                </Text>
              )}
              {timeline}
              <LibraryChanges status={status} />
            </>
          )}
        </Box>
      </chakra.dialog>
    </Portal>
  );
}

function JobEntry({
  job,
  controls,
  showIssues,
  onCloseIssues,
  label,
  onRefresh,
  onRetried,
}: {
  job: ScanJob;
  controls?: ReactNode;
  showIssues: boolean;
  onCloseIssues: () => void;
  label: string;
  onRefresh: () => Promise<void>;
  onRetried: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(showIssues);
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    'cancel' | 'pause' | 'resume' | 'retry' | null
  >(null);
  const pending = pendingAction !== null;
  const retryPending = useRef(false);
  const isActive = activeScanJob(job);
  const thumbnails = job.kind === 'thumbnails';
  const hasProgress =
    job.state === 'running' && (thumbnails ? job.discovered : (job.totalFiles ?? 0)) > 0;
  const indexing = hasProgress && !thumbnails;
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    libraryData({ kind: 'job_details', job_id: job.id }, 'job_details')
      .then((value) => {
        if (active) {
          setDetail(value);
          setDetailError(null);
        }
      })
      .catch((error) => {
        if (active) setDetailError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [expanded, job.id, job.skipped, job.errors, job.state]);
  async function action(kind: 'cancel' | 'pause' | 'resume') {
    if (pending || !isActive || job.state === 'cancel_requested') return;
    setPendingAction(kind);
    setActionError(null);
    try {
      await library({ kind, job_id: job.id });
      await onRefresh();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }
  async function retry() {
    if (isActive || retryPending.current) return;
    retryPending.current = true;
    setPendingAction('retry');
    setActionError(null);
    try {
      const next = await libraryData({ kind: 'retry', job_id: job.id }, 'job');
      if (next.rootId !== job.rootId || (next.kind ?? 'scan') !== (job.kind ?? 'scan')) {
        throw new Error('The retry returned a different job. Check Activity before retrying.');
      }
      try {
        await onRefresh();
      } catch (error) {
        setActionError(`Retry accepted, but Activity could not refresh. ${errorMessage(error)}`);
        return;
      }
      onRetried(next.id);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      retryPending.current = false;
      setPendingAction(null);
    }
  }
  const retryInDetails =
    expanded &&
    !detailError &&
    (job.errors > 0 || detail?.entries.some((entry) => entry.kind !== 'skipped'));
  const retryButton = !isActive && (
    <Button type="button" disabled={pending} onClick={() => void retry()}>
      <AppIcon icon={RotateCw} size={16} />
      {pendingAction === 'retry'
        ? 'Retrying…'
        : job.kind === 'thumbnails'
          ? 'Retry thumbnails'
          : 'Retry scan'}
    </Button>
  );
  const paused = job.state === 'paused';
  const thumbnailPause = thumbnails && !paused;
  const stopping = pendingAction === 'cancel' || job.state === 'cancel_requested';
  const pausing = pendingAction === 'pause' || job.state === 'pause_requested';
  return (
    <JobCard
      kind={job.kind ?? 'scan'}
      running={job.state === 'running'}
      label={`${thumbnails ? 'Thumbnail' : 'Scan'} job for ${label}`}
      title={scanJobTitle(job)}
      timing={
        hasProgress &&
        job.message.includes('remaining') && (
          <Flex className="job-remaining" align="center" gap="1.5" color="fg.muted">
            <AppIcon icon={Clock3} size={15} />
            <Text>{job.message}</Text>
          </Flex>
        )
      }
      expanded={expanded}
      onExpandedChange={(next) => {
        if (!next && showIssues) onCloseIssues();
        setExpanded(next);
        setDetail(null);
        setDetailError(null);
      }}
      summary={
        <>
          <ScanJobProgress job={job} label={label} showLibrary />
          <JobCounts job={job} />
          {controls}
          {actionError && (
            <Text
              role="alert"
              className="error"
              bg="danger.bg"
              color="danger.fg"
              p="3"
              borderRadius="control"
            >
              {actionError}
            </Text>
          )}
        </>
      }
    >
      <Flex align="center" wrap="wrap" gap="3" justify="space-between">
        <Text className="help" color="fg.muted" flex="1 1 16rem">
          {indexing
            ? 'Originals unchanged. The file count is an estimate.'
            : thumbnails && hasProgress
              ? 'Previews are generated without changing your originals.'
              : job.message}
        </Text>
        {(isActive || !retryInDetails) && (
          <Flex className="job-actions" align="center" gap="2" wrap="wrap">
            {isActive && !stopping && !controls && (
              <Button
                type="button"
                variant={paused ? 'solid' : 'outline'}
                borderColor={thumbnailPause ? 'transparent' : 'border.control'}
                color={thumbnailPause ? 'fg.secondary' : undefined}
                disabled={pending || pausing}
                onClick={() => void action(paused ? 'resume' : 'pause')}
              >
                <AppIcon icon={paused ? Play : thumbnails ? CirclePause : Pause} size={16} />
                {pendingAction === 'resume'
                  ? 'Resuming…'
                  : pausing
                    ? 'Pausing…'
                    : paused
                      ? 'Resume'
                      : 'Pause'}
              </Button>
            )}
            {isActive ? (
              <Button
                type="button"
                color="fg.secondary"
                disabled={pending || stopping}
                onClick={() => void action('cancel')}
              >
                <AppIcon icon={thumbnails ? Ban : Square} size={thumbnails ? 16 : 15} />
                {stopping ? 'Stopping…' : thumbnails ? 'Cancel thumbnails' : 'Cancel scan'}
              </Button>
            ) : (
              retryButton
            )}
          </Flex>
        )}
      </Flex>
      <JobDetails
        showIssues={showIssues}
        detail={detail}
        error={detailError}
        retry={retryInDetails ? retryButton : null}
      />
    </JobCard>
  );
}

function JobCounts({ job }: { job: ScanJob }) {
  const thumbnails = job.kind === 'thumbnails';
  const counts = [
    ...(!thumbnails ? [{ value: job.discovered, label: 'found' }] : []),
    { value: job.indexed, label: thumbnails ? 'generated' : 'indexed' },
    { value: job.skipped, label: thumbnails ? 'cached' : 'skipped' },
    {
      value: job.errors,
      label: thumbnails ? 'unavailable' : job.errors === 1 ? 'issue' : 'issues',
      alert: job.errors > 0,
    },
  ];
  if (job.state === 'queued' && counts.every(({ value }) => value === 0)) return null;
  return (
    <List.Root
      className="job-counts"
      aria-label="Job counts"
      unstyled
      display="flex"
      flexWrap="wrap"
      columnGap="5"
      rowGap="1"
      p="0"
      m="0"
      mt="3"
      containerType="inline-size"
    >
      {counts.map(({ value, label, alert }) => (
        <List.Item
          key={label}
          unstyled
          display="flex"
          alignItems="center"
          gap="1"
          color={alert ? 'fg' : 'fg.muted'}
          css={{ '@container (max-width: 26rem)': { flexBasis: '44%' } }}
        >
          {alert && <AppIcon icon={CircleAlert} size={15} />}
          <Text as="span" color={value ? 'fg' : 'fg.muted'} fontWeight="semibold">
            {value.toLocaleString()}
          </Text>{' '}
          {label}
        </List.Item>
      ))}
    </List.Root>
  );
}

function JobDetails({
  showIssues,
  detail,
  error,
  retry,
}: {
  showIssues: boolean;
  retry: ReactNode;
  detail: JobDetail | null;
  error: string | null;
}) {
  const group = useRef<HTMLDivElement>(null);
  const loaded = Boolean(detail || error);
  useEffect(() => {
    const panel = group.current;
    if (!showIssues || !loaded || !panel) return;
    // Thumbnail failures and load errors have no filter control.
    const selected = panel.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    (selected ?? panel).focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: 'start' });
  }, [showIssues, loaded]);
  return (
    <Box
      ref={group}
      tabIndex={-1}
      className="job-details"
      scrollMarginTop="16"
      outlineOffset="1"
      role="group"
      aria-label="Job details"
      mt="4"
      lineHeight="control"
    >
      {error ? (
        <Text role="alert" bg="danger.bg" color="danger.fg" p="3" borderRadius="control">
          {error}
        </Text>
      ) : !detail ? (
        <Text role="status">Loading job details…</Text>
      ) : (
        <JobDetailList detail={detail} retry={retry} initialFilter={showIssues ? 'issue' : 'all'} />
      )}
    </Box>
  );
}

const detailFilters = [
  { value: 'all', label: 'All' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'issue', label: 'Issues' },
] as const;
type DetailFilter = (typeof detailFilters)[number]['value'];
const detailLabels: Record<JobDetailKind, string> = {
  skipped: 'Skipped',
  issue: 'Issue',
  skipped_with_issue: 'Skipped with issue',
};

function detailCount(filter: DetailFilter, count: number, total: number) {
  if (!count) {
    if (filter === 'skipped') return 'No skipped items in the saved details.';
    if (filter === 'issue') return 'No issues in the saved details.';
    return 'No skipped items or issues recorded.';
  }
  if (count === total) return total === 1 ? '1 entry' : `${total} entries`;
  return `${count} of ${total} entries`;
}

function JobDetailList({
  detail,
  retry,
  initialFilter,
}: {
  detail: JobDetail;
  retry: ReactNode;
  initialFilter: DetailFilter;
}) {
  const [filter, setFilter] = useState<DetailFilter>(initialFilter);
  const filterId = useId();
  const thumbnails = detail.job.kind === 'thumbnails';
  const entries = new Map(detail.entries.map((entry) => [JSON.stringify(entry), entry]));
  const visible = Array.from(entries).filter(
    ([, entry]) => filter === 'all' || entry.kind === filter || entry.kind === 'skipped_with_issue',
  );

  return (
    <Flex direction="column" gap="3">
      {retry ? (
        <Flex align="center" gap="3" wrap="wrap">
          <Text color="fg.secondary" flex="1 1 16rem">
            {thumbnails
              ? 'Retry checks this library and reuses cached previews.'
              : 'Retry scans the whole library with its current settings and reuses unchanged metadata.'}
          </Text>
          {retry}
        </Flex>
      ) : (
        activeScanJob(detail.job) &&
        detail.job.errors > 0 && (
          <Text color="fg.muted">You can retry from Activity once this job finishes.</Text>
        )
      )}
      {!thumbnails && (
        <Box maxW="20rem">
          <VisuallyHidden id={filterId}>Filter details</VisuallyHidden>
          <SegmentedControl
            labelledBy={filterId}
            choices={detailFilters}
            value={filter}
            disabled={false}
            onChange={setFilter}
          />
        </Box>
      )}
      <Text role="status" color="fg.secondary">
        {detailCount(thumbnails ? 'issue' : filter, visible.length, entries.size)}
      </Text>
      {detail.entries.length >= 200 && (
        <Text color="fg.secondary">
          Only the first 200 entries are saved. Job totals may be higher.
        </Text>
      )}
      {visible.length > 0 && (
        <>
          <List.Root unstyled aria-label="Job details" m="0" p="0" css={{ '& p': { margin: 0 } }}>
            {visible.map(([key, entry]) => (
              <List.Item
                key={key}
                unstyled
                display="grid"
                gridTemplateColumns="minmax(0, 1fr) auto"
                gap="3"
                py="3"
                borderTop="1px solid {colors.border}"
              >
                <Box minW="0">
                  {entry.path && (
                    <Text fontWeight="medium">
                      <bdi>{folderDisplayPath(entry.path)}</bdi>
                    </Text>
                  )}
                  <Text color="fg.secondary">
                    <bdi>{entry.message}</bdi>
                  </Text>
                </Box>
                <Flex
                  as="span"
                  align="center"
                  alignSelf="start"
                  gap="1.5"
                  color={entry.kind === 'skipped' ? 'fg.muted' : 'fg'}
                >
                  <AppIcon icon={entry.kind === 'skipped' ? SkipForward : CircleAlert} size={15} />
                  {detailLabels[entry.kind]}
                </Flex>
              </List.Item>
            ))}
          </List.Root>
          {!thumbnails && filter === 'skipped' && (
            <Text color="fg.muted" mt="2">
              Change scan settings to include intentionally excluded files.
            </Text>
          )}
        </>
      )}
    </Flex>
  );
}
