import {
  Ban,
  ChevronDown,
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
import { PageHeader } from '@/components/PageHeader';
import {
  Badge,
  Box,
  Flex,
  Heading,
  List,
  Menu,
  Portal,
  Tabs,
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

import { activeJobCount, activeScanJob } from '../../utils/job-activity';

function currentJobOrder(state: string) {
  if (state === 'running') return 0;
  if (state === 'queued') return 3;
  if (state === 'paused') return 2;
  return 1; // Work still reaching a pause or cancellation boundary.
}

export function JobsPage({
  initialIssueJobId = null,
  status,
  onRefresh,
}: {
  initialIssueJobId?: string | null;
  status: LibraryStatus | null;
  onRefresh: () => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const [view, setView] = useState({ tab: 'current', issueJobId: initialIssueJobId });
  const target = status?.jobs.find((job) => job.id === view.issueJobId);
  // A scan may finish between clicking its count and loading the details.
  const tab = target ? (activeScanJob(target) ? 'current' : 'past') : view.tab;
  function selectTab(tab: string) {
    setView({ tab, issueJobId: null });
  }
  const currentTab = useRef<HTMLButtonElement>(null);
  const [retryId, setRetryId] = useState<string | null>(null);
  useEffect(() => {
    heading.current?.focus();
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
      key={playback.jobId}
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
  const activeCount = activeJobCount(status);
  const scanCard = (job: ScanJob) => (
    <JobEntry
      key={`scan-${job.id}`}
      job={job}
      showIssues={job.id === view.issueJobId}
      onCloseIssues={() => selectTab(tab)}
      label={status?.roots.find((root) => root.id === job.rootId)?.label ?? 'Library'}
      onRefresh={onRefresh}
      onRetried={(id) => {
        setRetryId(id);
        selectTab('current');
        currentTab.current?.focus();
      }}
    />
  );
  // Sort a new list, keeping the backend order for ties and the same card
  // keys through queue handoffs. Past Jobs retains its original chronology.
  const currentCards = [
    ...(preparing ? [{ state: 'running', card: playbackCard }] : []),
    ...active.map((job) => ({ state: job.state, card: scanCard(job) })),
    ...activeCopies.map((job) => ({
      state: job.state,
      card: <CopyJobProgress collapsible key={`copy-${job.id}`} job={job} onRefresh={onRefresh} />,
    })),
    ...inspections
      .filter((job) => ['queued', 'running', 'cancel_requested'].includes(job.state))
      .map((job) => ({
        state: job.state,
        card: (
          <InspectionJobProgress key={`inspection-${job.id}`} job={job} onRefresh={onRefresh} />
        ),
      })),
    ...originalJobs
      .filter((job) => ['queued', 'running'].includes(job.state))
      .map((job) => ({
        state: job.state,
        card: <OriginalJobProgress collapsible key={`original-${job.id}`} job={job} />,
      })),
  ].sort((left, right) => currentJobOrder(left.state) - currentJobOrder(right.state));
  return (
    <chakra.section
      className="jobs-page"
      css={{
        '& h2': { fontSize: '17px', letterSpacing: '0', margin: '0' },
        width: '100%',
        minWidth: '0',
        padding: '0',
        '@media (max-width: 760px)': { padding: '0' },
        '& p': { overflowWrap: 'anywhere' },
        '& li': { overflowWrap: 'anywhere' },
        '& > .help': { margin: '8px 0 0' },
      }}
      aria-labelledby={id}
    >
      <PageHeader>
        <chakra.header
          className="toolbar jobs-heading"
          css={{
            flexShrink: '0',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '16px',
            minHeight: '64px',
            padding: '12px 24px',
            borderBottom: '1px solid {colors.border}',
            background: '{colors.bg.toolbar}',
            '@media (max-width: 600px)': { minHeight: '64px', padding: '18px 24px' },
            marginBottom: '24px',
            '& h1': { margin: '0', fontSize: '24px' },
            margin: '0',
          }}
        >
          <Box>
            <Heading as="h1" unstyled id={id} ref={heading} tabIndex={-1}>
              Jobs
            </Heading>
          </Box>
          <Box
            className="header-actions"
            css={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <ThumbnailJobAction
              status={status}
              onRefresh={onRefresh}
              onStarted={() => {
                setRetryId(null);
                selectTab('current');
              }}
            />
          </Box>
        </chakra.header>
      </PageHeader>
      <Box className="jobs-content">
        {!status ? (
          <Text role="status" p="6">
            Connecting to jobs…
          </Text>
        ) : (
          <>
            {view.issueJobId && !target && (
              <Text role="status" mx="6" mt="4">
                This job is no longer in the recent jobs list.
              </Text>
            )}
            <Tabs.Root
              value={tab}
              activationMode="manual"
              onValueChange={(event) => {
                setRetryId(null);
                selectTab(event.value);
              }}
              lazyMount
              unmountOnExit
            >
              <Tabs.List
                aria-label="Job history"
                display="flex"
                width="full"
                p="0"
                gap="0"
                borderBottom="1px solid {colors.border.control}"
              >
                <Tabs.Trigger
                  ref={currentTab}
                  value="current"
                  aria-label={activeCount > 0 ? `Current Jobs (${activeCount})` : 'Current Jobs'}
                  display="inline-flex"
                  alignItems="center"
                  bg="transparent"
                  color="fg.muted"
                  borderRadius="0"
                  flex="0 0 auto"
                  justifyContent="center"
                  gap="2"
                  px="6"
                  py="3"
                  border="0"
                  borderBottom="2px solid transparent"
                  _selected={{ color: 'fg', borderBottomColor: 'fg' }}
                >
                  Current Jobs
                  {activeCount > 0 && (
                    <Badge
                      display="inline-flex"
                      justifyContent="center"
                      bg="brand.solid"
                      color="brand.contrast"
                      borderRadius="panel"
                      minW="20px"
                      lineHeight="control"
                      px="1.5"
                      fontSize="xs"
                      fontWeight="600"
                    >
                      {activeCount}
                    </Badge>
                  )}
                </Tabs.Trigger>
                <Tabs.Trigger
                  value="past"
                  bg="transparent"
                  color="fg.muted"
                  borderRadius="0"
                  flex="0 0 auto"
                  justifyContent="center"
                  px="6"
                  py="3"
                  border="0"
                  borderBottom="2px solid transparent"
                  _selected={{ color: 'fg', borderBottomColor: 'fg' }}
                >
                  Past Jobs
                </Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="current" p={{ base: '4', md: '6' }}>
                {activeCount === 0 && (
                  <Text color="fg.muted" my="4">
                    No running jobs.
                  </Text>
                )}
                {recent.some((job) => job.id === retryId) && (
                  <Text role="status">
                    The retry has finished. Open Past Jobs to see the result.
                  </Text>
                )}
                {currentCards.map(({ card }) => card)}
                {activeCopies.some((job) => job.action === 'copy_files') && <CopyIoControls />}
              </Tabs.Content>
              <Tabs.Content value="past" p={{ base: '4', md: '6' }}>
                {recent.length === 0 &&
                  (!playback || preparing) &&
                  copyJobs.every(copyJobActive) &&
                  inspections.every((job) =>
                    ['queued', 'running', 'cancel_requested'].includes(job.state),
                  ) &&
                  originalJobs.every((job) => ['queued', 'running'].includes(job.state)) && (
                    <Text color="fg.muted" my="4">
                      No past jobs.
                    </Text>
                  )}
                {!preparing && playbackCard}
                {recent.map(scanCard)}
                {copyJobs
                  .filter((job) => !copyJobActive(job))
                  .map((job) => (
                    <CopyJobProgress key={job.id} collapsible job={job} onRefresh={onRefresh}>
                      {job.action === 'prepare_names' && !job.readyReviewId && (
                        <ReopenPreparedCopy job={job} />
                      )}
                      {(job.action === 'copy_files' || job.readyReviewId) && (
                        <RetainedCopyInspection job={job} onRefresh={onRefresh} />
                      )}
                    </CopyJobProgress>
                  ))}
                {inspections
                  .filter((job) => !['queued', 'running', 'cancel_requested'].includes(job.state))
                  .map((job) => (
                    <InspectionJobProgress key={job.id} job={job} onRefresh={onRefresh} />
                  ))}
                <LibraryChanges status={status} />
                {originalJobs
                  .filter((job) => !['queued', 'running'].includes(job.state))
                  .map((job) => (
                    <OriginalJobProgress key={job.id} job={job} collapsible>
                      <OriginalHistoryReview job={job} />
                    </OriginalJobProgress>
                  ))}
              </Tabs.Content>
            </Tabs.Root>
          </>
        )}
      </Box>
    </chakra.section>
  );
}

function JobEntry({
  job,
  showIssues,
  onCloseIssues,
  label,
  onRefresh,
  onRetried,
}: {
  job: ScanJob;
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
        throw new Error('The retry returned a different job. Check Current Jobs before retrying.');
      }
      try {
        await onRefresh();
      } catch (error) {
        setActionError(`Retry accepted, but Jobs could not refresh. ${errorMessage(error)}`);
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
        hasProgress && (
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
            {isActive && !stopping && (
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

function ThumbnailJobAction({
  status,
  onRefresh,
  onStarted,
}: {
  status: LibraryStatus | null;
  onRefresh: () => Promise<void>;
  onStarted: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const roots = status?.roots ?? [];
  async function generate(rootId: string) {
    if (
      inFlight.current ||
      !roots.some((root) => root.id === rootId && root.availability === 'online')
    )
      return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await library({ kind: 'generate_thumbnails', root_id: rootId });
      await onRefresh();
      onStarted();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return (
    <Box className="thumbnail-job-action" maxW="full">
      <Menu.Root positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <Button
            type="button"
            disabled={pending || roots.length === 0}
            loading={pending}
            title={
              roots.length
                ? 'Choose a library to generate thumbnails; originals stay read-only.'
                : 'Add a library to generate thumbnails.'
            }
          >
            Generate Thumbnails
            <AppIcon icon={ChevronDown} size={16} />
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content
              aria-label="Choose thumbnail library"
              bg="bg.panel"
              color="fg"
              borderWidth="1px"
              borderColor="border.control"
              borderRadius="control"
              p="1"
              shadow="lg"
              minW="56"
              maxH="64"
              overflowY="auto"
              maxW="calc(100vw - 32px)"
            >
              {roots.map((root) => (
                <Menu.Item
                  key={root.id}
                  value={root.id}
                  px="3"
                  py="2"
                  _highlighted={{ bg: 'bg.hover' }}
                  disabled={pending || root.availability !== 'online'}
                  onSelect={() => void generate(root.id)}
                >
                  <Text as="span" overflowWrap="anywhere">
                    {root.label}
                    {root.availability !== 'online' ? ' (offline)' : ''}
                  </Text>
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      {error && (
        <Text role="alert" color="fg.error" fontSize="sm" mt="2" maxW="sm" overflowWrap="anywhere">
          {error}
        </Text>
      )}
    </Box>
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
          <Text color="fg.muted">You can retry from Past Jobs once this job finishes.</Text>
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
                      <bdi>{entry.path}</bdi>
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
