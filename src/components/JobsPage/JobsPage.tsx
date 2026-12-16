import { PageHeader } from '@/components/PageHeader';
import { Box, Heading, List, Menu, Portal, Tabs, Text, chakra } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { useEffect, useId, useRef, useState } from 'react';
import type { JobDetail, LibraryStatus, ScanJob } from '../../bindings';
import { errorMessage, library, libraryData } from '../../ipc';
import { ScanJobProgress } from '@/components/ScanJobProgress';
import { LibraryChanges } from '@/components/LibraryChanges';
import { CopyJobProgress, CopyIoControls } from '@/components/CopyJobProgress';
import { copyJobActive } from '../../library/copyJobs';
import { RetainedCopyInspection } from '@/components/RetainedCopyInspection';
import { ReopenPreparedCopy } from '@/components/VerifiedCopyWorkflow';
import { OriginalJobProgress } from '@/components/OriginalJobProgress';
import { OriginalHistoryReview } from '@/components/OriginalHistoryReview';
import { InspectionJobProgress } from '@/components/InspectionJobProgress';

import { activeJobCount, activeScanJob } from '../../utils/job-activity';
export function JobsPage({
  status,
  onRefresh,
}: {
  status: LibraryStatus | null;
  onRefresh: () => Promise<void>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const [tab, setTab] = useState('current');
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const active = status?.jobs.filter(activeScanJob) ?? [];
  const recent = status?.jobs.filter((job) => !activeScanJob(job)) ?? [];
  const copyJobs = status?.copyJobs ?? [];
  const activeCopies = copyJobs.filter(copyJobActive);
  const originalJobs = status?.originalJobs ?? [];
  const inspections = status?.inspectionJobs ?? [];
  const activeCount = activeJobCount(status);
  const entries = (jobs: ScanJob[]) =>
    jobs.map((job) => (
      <JobEntry
        key={job.id}
        job={job}
        label={status?.roots.find((root) => root.id === job.rootId)?.label ?? 'Library'}
        onRefresh={onRefresh}
      />
    ));
  return (
    <chakra.section
      className="jobs-page"
      css={{
        '& h2': { fontSize: '17px', letterSpacing: '0', margin: '0' },
        width: '100%',
        minWidth: '0',
        padding: '0',
        '@media (max-width: 760px)': { padding: '0' },
        '& h3': { margin: '0', fontSize: '13px', fontWeight: '550', overflowWrap: 'anywhere' },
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
              onStarted={() => setTab('current')}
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
            <Tabs.Root
              value={tab}
              activationMode="manual"
              onValueChange={(event) => setTab(event.value)}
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
                  value="current"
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
                  Current Jobs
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
                <Text color="fg.muted" my="4">
                  {activeCount
                    ? `${activeCount} running ${activeCount === 1 ? 'job' : 'jobs'}`
                    : 'No running jobs.'}
                </Text>
                {entries(active)}
                {activeCopies.map((job) => (
                  <CopyJobProgress key={job.id} job={job} onRefresh={onRefresh} />
                ))}
                {activeCopies.some((job) => job.action === 'copy_files') && <CopyIoControls />}
                {inspections
                  .filter((job) => ['queued', 'running', 'cancel_requested'].includes(job.state))
                  .map((job) => (
                    <InspectionJobProgress key={job.id} job={job} onRefresh={onRefresh} />
                  ))}
                {originalJobs
                  .filter((job) => ['queued', 'running'].includes(job.state))
                  .map((job) => (
                    <OriginalJobProgress key={job.id} job={job} />
                  ))}
              </Tabs.Content>
              <Tabs.Content value="past" p={{ base: '4', md: '6' }}>
                {recent.length === 0 &&
                  copyJobs.every(copyJobActive) &&
                  inspections.every((job) =>
                    ['queued', 'running', 'cancel_requested'].includes(job.state),
                  ) &&
                  originalJobs.every((job) => ['queued', 'running'].includes(job.state)) && (
                    <Text color="fg.muted" my="4">
                      No past jobs.
                    </Text>
                  )}
                {entries(recent)}
                {copyJobs
                  .filter((job) => !copyJobActive(job))
                  .map((job) => (
                    <Box key={job.id}>
                      <CopyJobProgress job={job} onRefresh={onRefresh} />
                      {job.action === 'prepare_names' && !job.readyReviewId && (
                        <ReopenPreparedCopy job={job} />
                      )}
                      {(job.action === 'copy_files' || job.readyReviewId) && (
                        <RetainedCopyInspection job={job} onRefresh={onRefresh} />
                      )}
                    </Box>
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
                    <Box key={job.id}>
                      <OriginalJobProgress job={job} />
                      <OriginalHistoryReview job={job} />
                    </Box>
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
  label,
  onRefresh,
}: {
  job: ScanJob;
  label: string;
  onRefresh: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    'cancel' | 'pause' | 'resume' | 'retry' | null
  >(null);
  const canceling = pendingAction !== null;
  const detailId = useId();
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    libraryData({ kind: 'job_details', job_id: job.id }, 'job_details')
      .then((value) => {
        if (active) setDetail(value);
      })
      .catch((error) => {
        if (active) setDetailError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [expanded, job.id, job.skipped, job.errors, job.state]);
  async function action(kind: 'cancel' | 'pause' | 'resume' | 'retry') {
    setPendingAction(kind);
    setCancelError(null);
    try {
      await library({ kind, job_id: job.id });
      await onRefresh();
    } catch (error) {
      setCancelError(errorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }
  return (
    <chakra.section
      data-job-kind={job.kind ?? 'scan'}
      className="job-row"
      css={{
        padding: '20px 0',
        borderBottom: '1px solid {colors.border}',
        '&:last-child': { borderBottom: '0', paddingBottom: '0' },
        '& p': { fontSize: '13px', lineHeight: '20px' },
      }}
      aria-label={`${job.kind === 'thumbnails' ? 'Thumbnail' : 'Scan'} job for ${label}`}
    >
      <Heading as="h3" unstyled>
        <bdi>{label}</bdi>
      </Heading>
      <ScanJobProgress job={job} label={label} />
      <JobCounts job={job} />
      <Text
        className="help"
        css={{ fontSize: '13px', color: '{colors.fg.muted}', lineHeight: '20px', margin: '8px 0' }}
      >
        {job.message}
      </Text>
      <Box
        className="job-actions"
        css={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px' }}
      >
        <Button
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => {
            setExpanded(!expanded);
            setDetail(null);
            setDetailError(null);
          }}
        >
          {expanded ? 'Hide details' : 'Details'}
        </Button>
        {['queued', 'running', 'pause_requested', 'paused'].includes(job.state) && (
          <Button
            disabled={canceling || job.state === 'pause_requested'}
            onClick={() => void action(job.state === 'paused' ? 'resume' : 'pause')}
          >
            {pendingAction === 'resume'
              ? 'Resuming…'
              : pendingAction === 'pause'
                ? 'Pausing…'
                : job.state === 'paused'
                  ? 'Resume'
                  : job.state === 'pause_requested'
                    ? 'Pausing…'
                    : 'Pause'}
          </Button>
        )}
        {!['queued', 'running', 'cancel_requested', 'pause_requested', 'paused'].includes(
          job.state,
        ) && (
          <Button disabled={canceling} onClick={() => void action('retry')}>
            {pendingAction === 'retry'
              ? 'Retrying…'
              : `Retry ${job.kind === 'thumbnails' ? 'thumbnails' : 'scan'}`}
          </Button>
        )}
        {['queued', 'running', 'cancel_requested', 'pause_requested', 'paused'].includes(
          job.state,
        ) && (
          <Button
            disabled={pendingAction === 'cancel' || job.state === 'cancel_requested'}
            onClick={() => void action('cancel')}
          >
            {pendingAction === 'cancel' || job.state === 'cancel_requested'
              ? 'Stopping…'
              : job.kind === 'thumbnails'
                ? 'Cancel thumbnails'
                : 'Cancel scan'}
          </Button>
        )}
      </Box>
      {cancelError && (
        <Text
          className="error"
          css={{
            border: '1px solid {colors.border.control}',
            borderRadius: 'var(--control-radius)',
            background: '{colors.danger.bg}',
            color: '{colors.danger.fg}',
            padding: '16px 20px',
            margin: '24px 0 0',
            fontSize: '13px',
            lineHeight: '1.6',
            '& p': { margin: '0' },
            '& button': {
              marginTop: '12px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              borderRadius: '4px',
              padding: '7px 12px',
            },
          }}
          role="alert"
        >
          {cancelError}
        </Text>
      )}
      {expanded && <JobDetails id={detailId} detail={detail} error={detailError} />}
    </chakra.section>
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
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" />
            </svg>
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
  return (
    <Text className="job-counts">
      {job.kind === 'thumbnails' ? (
        <>
          {job.indexed.toLocaleString()} generated · {job.skipped.toLocaleString()} cached ·{' '}
          {job.errors.toLocaleString()} unavailable
        </>
      ) : (
        <>
          {job.discovered.toLocaleString()} found · {job.indexed.toLocaleString()} indexed ·{' '}
          {job.skipped.toLocaleString()} skipped · {job.errors.toLocaleString()} issues
        </>
      )}
    </Text>
  );
}

function JobDetails({
  id,
  detail,
  error,
}: {
  id: string;
  detail: JobDetail | null;
  error: string | null;
}) {
  return (
    <Box
      id={id}
      className="job-details"
      css={{ fontSize: '13px', lineHeight: '20px', '& li': { overflowWrap: 'anywhere' } }}
    >
      {error ? (
        <Text
          className="error"
          css={{
            border: '1px solid {colors.border.control}',
            borderRadius: 'var(--control-radius)',
            background: '{colors.danger.bg}',
            color: '{colors.danger.fg}',
            padding: '16px 20px',
            margin: '24px 0 0',
            fontSize: '13px',
            lineHeight: '1.6',
            '& p': { margin: '0' },
            '& button': {
              marginTop: '12px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: 'inherit',
              borderRadius: '4px',
              padding: '7px 12px',
            },
          }}
          role="alert"
        >
          {error}
        </Text>
      ) : !detail ? (
        <Text role="status">Loading job details…</Text>
      ) : detail.issues.length ? (
        <>
          <Text
            className="help"
            css={{
              fontSize: '13px',
              color: '{colors.fg.muted}',
              lineHeight: '20px',
              margin: '8px 0',
            }}
          >
            Skip reasons and failures (up to 200 entries). Retry scans the saved scope again,
            reusing unchanged metadata. Change scan settings to include intentionally excluded
            files. Cached thumbnails are reused.
          </Text>
          <List.Root unstyled>
            {Array.from(new Set(detail.issues)).map((issue) => (
              <List.Item unstyled key={issue}>
                <bdi>{issue}</bdi>
              </List.Item>
            ))}
          </List.Root>
        </>
      ) : (
        <Text>No file issues recorded.</Text>
      )}
    </Box>
  );
}
