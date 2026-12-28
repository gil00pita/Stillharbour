import { UtilityNavigation } from '@/components/UtilityNavigation';
import { focusUtilitySection } from '@/utils/focus-utility-section';
import {
  HardDrive,
  ShieldCheck,
  TriangleAlert,
  FileCheck2,
  Fingerprint,
  FileSearch,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { PageHeader } from '@/components/PageHeader';
import { Field, Heading, Text, chakra } from '@chakra-ui/react';
import { Box } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { LibraryLocation } from '@/components/LibraryLocation';
import { UtilityGroup } from '@/components/UtilityGroup';
import { DuplicateMatchOptions } from '@/components/DuplicateMatchOptions';
import { InspectionChoiceCards } from '@/components/InspectionChoiceCards';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  HealthMode,
  InspectionInput,
  DuplicateOptions,
  DuplicatePage,
  FindingPage,
  InspectionJob,
  InspectionReport,
  LibraryStatus,
  PropertyRules,
} from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import { StorageExplorer } from '@/components/StorageExplorer';
import { InspectionDialog } from '@/components/InspectionDialog';
import { DuplicateStudio } from '@/components/DuplicateStudio';
import { IntegrityFindings } from '@/components/IntegrityFindings';
import { InspectionIssues } from '@/components/InspectionIssues';
import { displayBytes } from '../../inspection/format';
import { UtilityDetails } from '@/components/UtilityDetails';
import { UtilityHistory } from '@/components/UtilityHistory';
import { RelativeTime } from '@/components/RelativeTime';
import { formatScanDate } from '../../utils/format-scan-date';

export type InspectionSection = 'Duplicates' | 'Integrity' | 'Storage';
const fileScopeChoices = [
  {
    value: 'indexed_media_companions',
    label: 'Photos & companions',
  },
  {
    value: 'all_eligible_files',
    label: 'All eligible files',
  },
] as const;
const integrityChecks = [
  { value: 'compare_baseline', label: 'Compare with saved checksums', icon: FileCheck2 },
  { value: 'establish_baseline', label: 'Record new checksum baselines', icon: Fingerprint },
  { value: 'quick', label: 'Quick signature and header check', icon: FileSearch },
  { value: 'deep', label: 'Decode supported still images', icon: ImageIcon },
] as const;

const initialRules: PropertyRules = {
  logic: 'all',
  filename: true,
  extension: false,
  size: false,
  modified: false,
  created: false,
  readonly: false,
  content: false,
  toleranceMillis: 0,
  name: { lowercase: false, ignoreWhitespace: false, ignoredCharacters: '', unicodeNfc: false },
};
function active(job: InspectionJob | null) {
  return job !== null && ['queued', 'running', 'cancel_requested'].includes(job.state);
}
function taskMatches(job: InspectionJob, section: InspectionSection) {
  return (
    job.input.task.kind ===
    (section === 'Duplicates' ? 'duplicates' : section === 'Integrity' ? 'health' : 'storage')
  );
}

export function InspectionScreen({
  section,
  status,
  navigationControl,
  jobsControl,
}: {
  section: InspectionSection;
  status: LibraryStatus;
  navigationControl: ReactNode;
  jobsControl: ReactNode;
}) {
  const [rootIds, setRootIds] = useState(() => status.roots.map((root) => root.id));
  const [scope, setScope] = useState<'indexed_media_companions' | 'all_eligible_files'>(
    section === 'Storage' ? 'all_eligible_files' : 'indexed_media_companions',
  );
  const [options, setOptions] = useState<DuplicateOptions>({
    mode: 'exact_content',
    algorithm: 'blake3',
    rules: initialRules,
    excludeHardlinkedObjects: false,
  });
  const [healthMode, setHealthMode] = useState<HealthMode>('compare_baseline');
  const [baselineAcknowledged, setBaselineAcknowledged] = useState(false);
  const [job, setJob] = useState<InspectionJob | null>(null);
  const [history, setHistory] = useState<InspectionJob[]>([]);
  const [report, setReport] = useState<InspectionReport | null>(null);
  const [files, setFiles] = useState<FindingPage | null>(null);
  const [groups, setGroups] = useState<DuplicatePage | null>(null);
  const [viewedJob, setViewedJob] = useState<InspectionJob | null>(null);
  const [loading, setLoading] = useState(true);
  const settings = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLElement>(null);
  const [storageDetailsOpen, setStorageDetailsOpen] = useState(false);
  const storageHeader = useRef<HTMLDivElement>(null);
  const storageDetailsOpener = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pinnedHistory = useRef(false);
  const [historical, setHistorical] = useState(false);
  const resultEpoch = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedResults, setFailedResults] = useState<InspectionJob | null>(null);
  const [reload, setReload] = useState(0);
  const epoch = useRef(0);
  const running = active(job);
  const jobId = job?.id ?? null;
  const activity = status.activityQueue?.find((entry) => entry.id === jobId);
  const queueMessage =
    job?.state === 'cancel_requested'
      ? null
      : activity?.state === 'paused'
        ? 'Inspection paused. Resume in Activity.'
        : activity?.state === 'pause_requested'
          ? 'Pausing inspection…'
          : activity?.state === 'queued'
            ? 'Inspection queued. Manage priority in Activity.'
            : null;
  const loadResults = useCallback(async (record: InspectionJob, token: number) => {
    try {
      const [summary, rows, matches] = await Promise.all([
        libraryData({ kind: 'inspection_report', job_id: record.id }, 'inspection_report'),
        libraryData(
          { kind: 'inspection_findings', job_id: record.id, after: null },
          'inspection_findings',
        ),
        record.input.task.kind === 'duplicates'
          ? libraryData(
              { kind: 'inspection_groups', job_id: record.id, after: null },
              'inspection_groups',
            )
          : Promise.resolve(null),
      ]);
      if (token !== resultEpoch.current) return;
      setViewedJob(record);
      setReport(summary);
      setFiles(rows);
      setGroups(matches);
      setFailedResults(null);
    } catch (failure) {
      if (token === resultEpoch.current) setFailedResults(record);
      throw failure;
    }
  }, []);
  useEffect(() => {
    let disposed = false;
    void libraryData({ kind: 'inspection_jobs' }, 'inspection_jobs')
      .then(async (jobs) => {
        if (disposed) return;
        const matching = jobs.filter((record) => taskMatches(record, section));
        setHistory(matching);
        const latest = matching[0];
        if (!latest) return;
        setJob(latest);
        setRootIds(latest.input.rootIds);
        setScope(latest.input.scope);
        if (latest.input.task.kind === 'duplicates') setOptions(latest.input.task.options);
        if (latest.input.task.kind === 'health')
          setHealthMode(
            latest.input.task.mode === 'establish_baseline'
              ? 'compare_baseline'
              : latest.input.task.mode,
          );
        const retained =
          matching.find((record) => ['completed', 'partial'].includes(record.state)) ??
          matching.find((record) => !active(record));
        if (retained) await loadResults(retained, ++resultEpoch.current);
        if (disposed || active(latest)) return;
        if (latest.state === 'failed' || latest.state === 'canceled') return;
        if (jobs.some(active)) {
          setNotice(
            'Another inspection is in Activity. You can queue a new scan while viewing saved results.',
          );
          return;
        }
        if (
          !latest.input.rootIds.every((id) =>
            status.roots.some((root) => root.id === id && root.availability === 'online'),
          )
        ) {
          setNotice(
            'Saved results are available. Reconnect the selected libraries to check for changes.',
          );
          return;
        }
        // Reconciliation is a new read-only run. Never replay baseline establishment.
        const input: InspectionInput =
          latest.input.task.kind === 'health' && latest.input.task.mode === 'establish_baseline'
            ? { ...latest.input, task: { kind: 'health', mode: 'compare_baseline' } }
            : latest.input;
        setNotice('Checking for changes in the background. Your saved results stay available.');
        const next = await libraryData({ kind: 'inspection_start', input }, 'inspection_job');
        if (!disposed) {
          setJob(next);
          setHistory((previous) =>
            [next, ...previous.filter((record) => record.id !== next.id)].slice(0, 64),
          );
        }
      })
      .catch((failure) => {
        if (!disposed) {
          setNotice(null);
          setError(errorMessage(failure));
        }
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
      resultEpoch.current += 1;
    };
    // Opening a utility restores its scope once; changing draft settings must not restart a scan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, loadResults, reload]);
  useEffect(() => {
    if (!jobId || !running) return;
    const id = jobId;
    const token = epoch.current;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await libraryData({ kind: 'inspection_job', job_id: id }, 'inspection_job');
        if (stopped || token !== epoch.current) return;
        setJob(next);
        setHistory((previous) =>
          [next, ...previous.filter((record) => record.id !== next.id)].slice(0, 64),
        );
        if (!active(next)) {
          if (!pinnedHistory.current && ['completed', 'partial'].includes(next.state))
            await loadResults(next, ++resultEpoch.current);
          if (next.state === 'completed') {
            setNotice(
              next.input.task.kind === 'storage'
                ? null
                : 'Latest scan finished. Earlier versions remain available in history.',
            );
          } else {
            setNotice('Scan stopped with an incomplete outcome. Review its status and coverage.');
          }
          return;
        }
      } catch (failure) {
        if (!stopped && token === epoch.current) setError(errorMessage(failure));
      }
      if (!stopped) timer = setTimeout(() => void poll(), 600);
    }
    timer = setTimeout(() => void poll(), 200);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [jobId, running, loadResults]);
  useEffect(
    () => () => {
      epoch.current += 1;
    },
    [],
  );
  async function start() {
    const token = ++epoch.current;
    setBusy(true);
    setError(null);
    setFailedResults(null);
    pinnedHistory.current = false;
    setHistorical(false);
    setNotice(null);
    try {
      const next = await libraryData(
        {
          kind: 'inspection_start',
          input: {
            rootIds,
            scope,
            task:
              section === 'Duplicates'
                ? { kind: 'duplicates', options }
                : section === 'Integrity'
                  ? { kind: 'health', mode: healthMode }
                  : { kind: 'storage' },
          },
        },
        'inspection_job',
      );
      if (token === epoch.current) {
        setJob(next);
        requestAnimationFrame(() => focusUtilitySection(results.current));
        setHistory((previous) => [next, ...previous].slice(0, 64));
      }
    } catch (failure) {
      if (token === epoch.current) setError(errorMessage(failure));
    } finally {
      if (token === epoch.current) setBusy(false);
    }
  }
  async function retryResults() {
    if (!failedResults) return;
    setBusy(true);
    setError(null);
    try {
      await loadResults(failedResults, ++resultEpoch.current);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function selectJob(record: InspectionJob) {
    if (active(record)) {
      pinnedHistory.current = false;
      return;
    }
    pinnedHistory.current = true;
    setHistorical(true);
    setError(null);
    try {
      await loadResults(record, ++resultEpoch.current);
      focusUtilitySection(results.current);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  async function stop() {
    if (!job) return;
    const token = epoch.current;
    setBusy(true);
    try {
      const next = await libraryData(
        { kind: 'inspection_cancel', job_id: job.id },
        'inspection_job',
      );
      if (token === epoch.current) setJob(next);
    } catch (failure) {
      if (token === epoch.current) setError(errorMessage(failure));
    } finally {
      if (token === epoch.current) setBusy(false);
    }
  }
  async function nextFiles() {
    if (!viewedJob || !files?.next) return;
    const token = resultEpoch.current;
    try {
      const page = await libraryData(
        { kind: 'inspection_findings', job_id: viewedJob.id, after: files.next },
        'inspection_findings',
      );
      if (token === resultEpoch.current) setFiles(page);
    } catch (failure) {
      if (token === resultEpoch.current) setError(errorMessage(failure));
    }
  }
  async function nextGroups() {
    if (!viewedJob || !groups?.next) return;
    const token = resultEpoch.current;
    try {
      const page = await libraryData(
        { kind: 'inspection_groups', job_id: viewedJob.id, after: groups.next },
        'inspection_groups',
      );
      if (token === resultEpoch.current) setGroups(page);
    } catch (failure) {
      if (token === resultEpoch.current) setError(errorMessage(failure));
    }
  }
  const unavailable = rootIds.some(
    (id) => status.roots.find((root) => root.id === id)?.availability !== 'online',
  );
  const invalidRules =
    options.mode === 'properties' &&
    ![
      options.rules.filename,
      options.rules.extension,
      options.rules.size,
      options.rules.modified,
      options.rules.created,
      options.rules.readonly,
      options.rules.content,
    ].some(Boolean);
  function scanBlocker() {
    if (running) return 'Inspection in progress';
    if (!rootIds.length) return 'Select at least one library to continue.';
    if (unavailable) return 'Reconnect or deselect unavailable libraries.';
    if (invalidRules) return 'Choose at least one property criterion.';
    if (section === 'Integrity' && healthMode === 'establish_baseline' && !baselineAcknowledged)
      return 'Confirm that you want to record new baselines.';
    return null;
  }
  const blockedReason = scanBlocker();
  const completedReport =
    section !== 'Storage' &&
    job?.id === viewedJob?.id &&
    job?.state === 'completed' &&
    !job.limited;
  const libraryNames = viewedJob?.input.rootIds
    .map(
      (id) =>
        status.roots.find((root) => root.id === id)?.label ??
        `Previously registered folder ${id.slice(0, 8)}`,
    )
    .join(', ');
  const versionLabel =
    viewedJob &&
    (section === 'Storage' ? (
      <Text>
        Updated <RelativeTime value={viewedJob.updatedAt} /> ·{' '}
        {viewedJob.state.replaceAll('_', ' ')}
        {historical ? ' · Historical version' : ''}
      </Text>
    ) : (
      <Box
        display="flex"
        flexWrap="wrap"
        alignItems="baseline"
        justifyContent="space-between"
        gap="2"
        fontSize="sm"
        color="fg.secondary"
        mb="2"
      >
        <Box as="span" fontWeight={500} color="fg">
          {viewedJob.filesChecked.toLocaleString()}{' '}
          {viewedJob.filesChecked === 1 ? 'file' : 'files'} examined ·{' '}
          {viewedJob.state.replaceAll('_', ' ')}
        </Box>
        <span>
          Showing scan from {formatScanDate(viewedJob.startedAt)}
          {historical ? ' · Historical version' : ''}
        </span>
      </Box>
    ));
  const progress = job && running && (
    <chakra.section
      className="inspection-job"
      aria-label="Inspection job"
      display="flex"
      alignItems="center"
      gap="3"
      flexWrap="wrap"
      pb="3"
      mb="4"
      borderBottom="1px solid {colors.border}"
    >
      <Box flex="1 1 16rem" minW="0">
        <Text role="status" fontWeight="medium" m="0" overflowWrap="anywhere">
          {queueMessage ?? job.message}
        </Text>
        <Text fontSize="sm" m="0">
          {job.filesObserved.toLocaleString()} observed · {job.filesChecked.toLocaleString()}{' '}
          examined · {displayBytes(job.bytesRead)} read · {job.issues.toLocaleString()} issues
        </Text>
        {job.state === 'running' && !queueMessage && (
          <chakra.progress display="block" w="full" mt="2" aria-label="Inspection in progress" />
        )}
      </Box>
      <Button disabled={busy || job.state === 'cancel_requested'} onClick={() => void stop()}>
        {job.state === 'cancel_requested' ? 'Stopping…' : 'Cancel inspection'}
      </Button>
    </chakra.section>
  );
  const inspectionDetails = (
    <>
      <Box
        ref={settings}
        tabIndex={-1}
        role="region"
        aria-label="Scan settings"
        css={{
          '&.scan-settings': {
            maxWidth: '55rem',
            mx: 'auto',
            pt: history.length && section === 'Storage' ? 0 : '4',
          },
          '& .scan-heading': {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '3',
            minH: '2rem',
            flexWrap: 'wrap',
          },
          '& .scan-heading button': { color: 'brand.solid' },
          '& .scan-heading strong': { fontSize: 'lg', fontWeight: 600, letterSpacing: '-0.02em' },
          '& .scan-options label:not(.inspection-choice-card)': {
            display: 'flex',
            alignItems: 'center',
            minH: '3.5rem',
            px: '5',
            py: '2',
            m: 0,
            gap: '3',
            fontSize: 'md',
            cursor: 'pointer',
            color: 'fg',
            flexDirection: 'row',
          },
          '& .scan-options input, & .inspection-roots input': {
            flexShrink: 0,
            width: '1.15rem',
            height: '1.15rem',
            m: 0,
            cursor: 'pointer',
          },
          '& .scan-options input': { ms: 'auto' },
          '& .inspection-roots': {
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, 22rem),1fr))',
            gap: '4',
            '@container (min-width: 410px) and (max-width: 630px)': {
              gridTemplateColumns: 'repeat(auto-fit,minmax(14rem,1fr))',
              gap: '3',
              '& > label:not(:only-child) > span': {
                pe: 0,
                columnGap: '1',
                '& > bdi': { gridColumn: '1 / -1' },
                '& > bdi:first-of-type': { pe: '6', fontSize: 'sm' },
                '& > svg': { gridRow: '3', w: '2.5rem' },
                '& > span': { fontSize: 'xs', gap: '1' },
              },
            },
          },
          '& .inspection-roots > label': {
            position: 'relative',
            display: 'grid',
            alignItems: 'center',
            m: 0,
            gap: '3',
            p: '5',
            border: '1px solid transparent',
            borderRadius: 'panel',
            bg: 'bg.panel',
            cursor: 'pointer',
            '& > input': { position: 'absolute', insetInlineEnd: '4', top: '4' },
            '& > span': { pe: '6' },
            '& > span > svg': { alignSelf: 'end' },
            '&[data-base=true]:has(:checked)': { bg: 'accent.subtle' },
            '&[data-base=false]:has(:checked)': { bg: 'lavender.subtle' },
            '&:has(:checked)': { borderColor: 'brand.solid' },
            '&:hover': { borderColor: 'brand.solid' },
            '&:has(input:focus-visible)': {
              outline: '2px solid {colors.brand.solid}',
              outlineOffset: '3px',
            },
          },
          '@media (max-width: 800px)': {
            '&.scan-settings': { pt: 0 },
            '& .inspection-roots > label': { gap: '3', p: '4' },
          },
        }}
        className="scan-settings"
      >
        {section === 'Storage' && history.length > 0 && (
          <Heading as="h3" mb="4">
            Storage measurement settings
          </Heading>
        )}
        <chakra.fieldset
          disabled={busy || running}
          className={`inspection-controls ${section === 'Duplicates' ? 'duplicate-controls' : ''}`}
          css={{
            border: 0,
            padding: 0,
            margin: 0,
            minWidth: 0,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: '4',
            containerType: 'inline-size',
            '& p': {
              fontSize: 'sm',
              lineHeight: '1.55',
              m: 0,
              maxWidth: '56ch',
              textWrap: 'pretty',
              overflowWrap: 'anywhere',
            },
            '& > fieldset': {
              border: 0,
              borderTop: '1px solid {colors.border}',
              m: 0,
              px: 0,
              minWidth: 0,
            },
            '& > fieldset > legend': { fontWeight: 600, pe: '3' },
            '& .inspection-rule-options label': { minHeight: '2rem', my: '1' },
            '& .duplicate-advanced-options > label': { my: 0 },
            '& :is(input, select, label)': { scrollMarginBottom: '8rem' },
          }}
        >
          <chakra.legend
            className="screen-reader-status"
            css={{
              '&.screen-reader-status': {
                position: 'absolute',
                width: '1px',
                height: '1px',
                overflow: 'hidden',
                clipPath: 'inset(50%)',
              },
            }}
          >
            {section === 'Duplicates'
              ? 'Find duplicate clusters'
              : section === 'Integrity'
                ? 'Check file health'
                : 'Measure storage usage'}
          </chakra.legend>
          <Box className="scan-heading">
            <strong>Libraries</strong>
            <Box display="flex" alignItems="center" gap="3" fontSize="sm" color="fg.secondary">
              <span aria-live="polite">{rootIds.length} selected</span>
              {status.roots.length > 1 && (
                <Button
                  type="button"
                  bg="transparent"
                  _hover={{ bg: 'bg.hover' }}
                  onClick={() =>
                    setRootIds(
                      status.roots.every((root) => rootIds.includes(root.id))
                        ? []
                        : status.roots.map((root) => root.id),
                    )
                  }
                >
                  {status.roots.every((root) => rootIds.includes(root.id))
                    ? 'Clear selection'
                    : 'Select all'}
                </Button>
              )}
            </Box>
          </Box>
          <Box role="group" aria-label="Libraries" className="inspection-roots">
            {rootIds
              .filter((id) => !status.roots.some((root) => root.id === id))
              .map((id) => (
                <Field.Root key={id} asChild unstyled>
                  <label>
                    <input
                      type="checkbox"
                      checked
                      onChange={() => setRootIds((ids) => ids.filter((value) => value !== id))}
                    />
                    <Box as="span">
                      Previously registered folder {id.slice(0, 8)}
                      <chakra.small display="block">
                        Unavailable · exclude from the next scan to continue
                      </chakra.small>
                    </Box>
                  </label>
                </Field.Root>
              ))}
            {status.roots.map((root) => (
              <Field.Root key={root.id} asChild unstyled>
                <label data-base={root.isBase}>
                  <LibraryLocation root={root} />
                  <input
                    type="checkbox"
                    checked={rootIds.includes(root.id)}
                    onChange={(event) =>
                      setRootIds(
                        event.target.checked
                          ? [...rootIds, root.id]
                          : rootIds.filter((id) => id !== root.id),
                      )
                    }
                  />
                </label>
              </Field.Root>
            ))}
          </Box>
          <Box className="scan-heading" mt="4">
            <strong>
              {section === 'Duplicates'
                ? 'Matching'
                : section === 'Integrity'
                  ? 'File checks'
                  : 'Files to measure'}
            </strong>
            <Box
              as="span"
              fontSize="sm"
              color="fg.secondary"
              display="flex"
              alignItems="center"
              gap="1.5"
            >
              <AppIcon icon={ShieldCheck} size={16} /> Read-only
            </Box>
          </Box>
          <UtilityGroup className="scan-options">
            <InspectionChoiceCards
              label="File scope"
              value={scope}
              choices={fileScopeChoices}
              disabled={busy || running}
              onChange={setScope}
            />
            {section === 'Duplicates' && (
              <DuplicateMatchOptions
                options={options}
                onChange={setOptions}
                disabled={busy || running}
              />
            )}
            {section === 'Duplicates' && options.mode === 'properties' && (
              <PropertyControls
                rules={options.rules}
                disabled={busy || running}
                onChange={(rules) => setOptions({ ...options, rules })}
              />
            )}
            {section === 'Integrity' && (
              <Box
                role="radiogroup"
                aria-label="Integrity mode"
                className="integrity-modes"
                css={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
                  gap: '3',
                  p: '4',
                  '&.integrity-modes > label:not(.inspection-choice-card)': {
                    border: '1px solid transparent',
                    borderRadius: 'panel',
                    minH: '5rem',
                    px: '4',
                    py: '3',
                    lineHeight: 1.4,
                    fontWeight: 500,
                    fontSize: 'sm',
                    '& svg': { flexShrink: 0, boxSize: '1.6rem' },
                    '&:has([value=compare_baseline])': {
                      bg: 'mint.subtle',
                      '& svg': { color: 'mint.fg' },
                    },
                    '&:has([value=establish_baseline])': {
                      bg: 'lavender.subtle',
                      '& svg': { color: 'lavender.fg' },
                    },
                    '&:has([value=quick])': {
                      bg: 'amber.subtle',
                      '& svg': { color: 'amber.fg' },
                    },
                    '&:has([value=deep])': {
                      bg: 'accent.subtle',
                      '& svg': { color: 'brand.solid' },
                    },
                    '&:has(:checked)': { borderColor: 'brand.solid', fontWeight: 600 },
                    '&:hover': { borderColor: 'brand.solid' },
                  },
                  '@container (max-width: 600px)': {
                    gridTemplateColumns: 'minmax(0,1fr)',
                    '&.integrity-modes > label:not(.inspection-choice-card)': { minH: '3.5rem' },
                  },
                }}
              >
                {integrityChecks.map((check) => (
                  <Field.Root key={check.value} asChild unstyled>
                    <label>
                      <AppIcon icon={check.icon} />
                      {check.label}
                      <input
                        type="radio"
                        name="integrity-mode"
                        value={check.value}
                        checked={healthMode === check.value}
                        onChange={() => {
                          setHealthMode(check.value);
                          setBaselineAcknowledged(false);
                        }}
                      />
                    </label>
                  </Field.Root>
                ))}
              </Box>
            )}
          </UtilityGroup>
          {section === 'Integrity' && healthMode === 'establish_baseline' && (
            <Field.Root asChild unstyled>
              <label>
                <input
                  type="checkbox"
                  checked={baselineAcknowledged}
                  onChange={(event) => setBaselineAcknowledged(event.target.checked)}
                />
                Record new checksums and keep all earlier baselines.
              </label>
            </Field.Root>
          )}
          <Box
            position="sticky"
            bottom="-24px"
            css={{
              '&:has(details[open])': { position: 'static' },
              '@media (max-width: 800px)': { bottom: '-16px' },
            }}
            bg="bg.canvas"
            zIndex="1"
            display="flex"
            alignItems="start"
            justifyContent="space-between"
            gap="3"
            flexWrap="wrap"
            py="3"
          >
            <Box flex="1 1 14rem" minWidth={0}>
              <UtilityDetails label="What gets scanned">
                <Text>
                  Photos &amp; companions includes indexed photos, videos and their companion files.
                  All eligible files also includes other file types.
                </Text>
                <Text>
                  Library exclusions apply. Gallery filters don’t. Scans report links, special files
                  and cloud placeholders without following links or downloading files.
                </Text>
                {section === 'Duplicates' && (
                  <Text>
                    Identical files must match byte for byte. SHA-1 and MD5 are for compatibility
                    only. Direct bytes skips the full-file hash.
                  </Text>
                )}
                {section === 'Integrity' && (
                  <Text>
                    A baseline stores a whole-file checksum. Changes can come from edits or damage.
                    A header check only reads part of the file. Deep checks decode supported still
                    images. No check verifies a restore.
                  </Text>
                )}
              </UtilityDetails>
              <Box role="status" fontSize="sm" color="fg.secondary">
                {blockedReason ??
                  (section === 'Duplicates' && options.mode !== 'exact_content'
                    ? 'Candidates only · Review matches manually'
                    : null)}
              </Box>
            </Box>
            <Button
              className="primary"
              disabled={loading || Boolean(blockedReason)}
              onClick={() => void start()}
            >
              <AppIcon
                icon={
                  section === 'Duplicates'
                    ? Search
                    : section === 'Integrity'
                      ? ShieldCheck
                      : HardDrive
                }
                size={16}
              />
              {section === 'Integrity'
                ? healthMode === 'establish_baseline'
                  ? 'Establish checksum baselines'
                  : healthMode === 'quick'
                    ? 'Check headers'
                    : healthMode === 'deep'
                      ? 'Check images'
                      : 'Compare checksums'
                : section === 'Duplicates'
                  ? 'Find duplicates'
                  : 'Measure storage'}
            </Button>
          </Box>
        </chakra.fieldset>
      </Box>
      {history.length > 0 && (
        <chakra.section
          aria-label="Scan results"
          ref={results}
          tabIndex={-1}
          css={{
            mt: '4',
            minHeight: section === 'Storage' ? 'auto' : '100%',
            pt: '3',
            borderTop: '1px solid {colors.border}',
            overflowWrap: 'anywhere',
            '& > p': { my: '2', lineHeight: 1.55, maxWidth: 'none', fontSize: 'sm' },
          }}
        >
          {progress}
          {section !== 'Storage' && versionLabel}

          {job && !running && !completedReport && (
            <chakra.section
              className="inspection-job"
              css={{
                '& strong': { color: 'brand.solid' },
                borderRadius: 'control',
                p: '4',
                my: '4',
                bg: 'bg.panel',
                '& > h2': { m: 0, fontSize: 'md', fontWeight: 600, textTransform: 'capitalize' },
                '& > p': { mt: '2', mb: 0, fontSize: 'sm', lineHeight: 1.55, maxWidth: '68ch' },
                '& > button': { mt: '3' },
              }}
              aria-label="Inspection job"
            >
              <Heading as="h2" unstyled>
                {job.state.replaceAll('_', ' ')}
              </Heading>
              <Text role="status">{job.message}</Text>
              <Text>
                {job.filesObserved.toLocaleString()} observed · {job.filesChecked.toLocaleString()}{' '}
                examined · {displayBytes(job.bytesRead)} read · {job.issues.toLocaleString()} issues
              </Text>
              {(job.state === 'failed' || job.state === 'canceled') && (
                <Button
                  disabled={busy || loading || rootIds.length === 0 || unavailable || invalidRules}
                  onClick={() => {
                    if (section === 'Integrity' && healthMode === 'establish_baseline') {
                      setBaselineAcknowledged(false);
                      focusUtilitySection(settings.current);
                    } else {
                      void start();
                    }
                  }}
                >
                  {section === 'Integrity' ? 'Retry integrity check' : 'Retry inspection'}
                </Button>
              )}
              {job.limited && (
                <Text>
                  Inspection reached a bound. These results do not cover the whole selected scope.
                </Text>
              )}
              {(section === 'Storage' || viewedJob?.id !== job.id) && (
                <Text>
                  Retained scope: {job.input.scope.replaceAll('_', ' ')} ·{' '}
                  {job.input.rootIds
                    .map(
                      (id) =>
                        status.roots.find((root) => root.id === id)?.label ??
                        `Previously registered folder ${id.slice(0, 8)}`,
                    )
                    .join(', ')}
                  .
                </Text>
              )}
            </chakra.section>
          )}
          {report && (
            <>
              {(!report.coverage.enumerationComplete ||
                report.coverage.inaccessibleEntries > 0 ||
                report.coverage.incompleteDirectories > 0) && (
                <Text className="inspection-coverage" role="status">
                  Incomplete inventory · {report.coverage.inaccessibleEntries} inaccessible or
                  unsupported · {report.coverage.incompleteDirectories} incomplete directories
                </Text>
              )}
              <Box display="flex" gap="3" flexWrap="wrap" alignItems="start" mt="2">
                {viewedJob &&
                  (section === 'Storage' ||
                    viewedJob.issues > 0 ||
                    !report.coverage.enumerationComplete ||
                    report.coverage.inaccessibleEntries > 0 ||
                    report.coverage.incompleteDirectories > 0) && (
                    <InspectionIssues key={viewedJob.id} jobId={viewedJob.id} />
                  )}
                <UtilityDetails label="Scan details">
                  {section !== 'Storage' && viewedJob && (
                    <Text>
                      {
                        fileScopeChoices.find((choice) => choice.value === viewedJob.input.scope)
                          ?.label
                      }{' '}
                      · {libraryNames}
                    </Text>
                  )}
                  {completedReport && job && (
                    <Text>
                      {job.message} {job.filesObserved.toLocaleString()} observed ·{' '}
                      {displayBytes(job.bytesRead)} read · {job.issues.toLocaleString()} issues
                    </Text>
                  )}
                  <Text>
                    Inventory: {report.coverage.enumerationComplete ? 'completed' : 'incomplete'} ·{' '}
                    {report.coverage.excludedEntries} excluded entries/scopes ·{' '}
                    {report.coverage.inaccessibleEntries} inaccessible/unsupported entries ·{' '}
                    {report.coverage.incompleteDirectories} incomplete directories.
                  </Text>
                  {section === 'Duplicates' && <Text>{report.id3Applicability}</Text>}
                </UtilityDetails>
              </Box>
            </>
          )}
          {section === 'Duplicates' && viewedJob && (
            <DuplicateStudio
              key={`${viewedJob.id}:${groups?.groups[0]?.id ?? 'empty'}`}
              job={viewedJob}
              groups={groups}
              findings={files}
              status={status}
              next={() => void nextGroups()}
            />
          )}
          {files && section === 'Integrity' && (
            <chakra.section aria-label="Inspected files">
              <IntegrityFindings key={viewedJob?.id} rows={files.rows} />
              {files.next && <Button onClick={() => void nextFiles()}>Next file page</Button>}
            </chakra.section>
          )}
        </chakra.section>
      )}
    </>
  );
  return (
    <Box
      className={`inspection-page inspection-section-${section.toLowerCase()}`}
      css={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: '0' }}
    >
      <PageHeader>
        <chakra.header
          className="toolbar"
          css={{
            flexShrink: '0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            minHeight: '64px',
            padding: '12px 24px',
            borderBottom: '1px solid {colors.border}',
            background: '{colors.bg.toolbar}',
            '@media (max-width: 600px)': { minHeight: '64px', padding: '18px 24px' },
          }}
        >
          {navigationControl}
          <Heading as="h1" unstyled>
            {section}
          </Heading>
          {section === 'Storage' && <Box ref={storageHeader} display="contents" />}
          <Box
            className="header-actions"
            css={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            {section === 'Storage' ? (
              <>
                {(viewedJob || job) && (
                  <Button
                    ref={storageDetailsOpener}
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setStorageDetailsOpen(true)}
                    flexShrink={0}
                    px={{ base: '2', md: '3' }}
                  >
                    Scan settings
                  </Button>
                )}
                {(job?.limited || (report && !report.coverage.enumerationComplete)) && (
                  <chakra.small
                    role="status"
                    title="Incomplete measurement"
                    css={{
                      '& svg': { display: 'none' },
                      '@media (max-width: 980px)': {
                        '& svg': { display: 'block' },
                        '& span': {
                          position: 'absolute',
                          clipPath: 'inset(50%)',
                          boxSize: '1px',
                          overflow: 'hidden',
                        },
                      },
                    }}
                  >
                    <AppIcon icon={TriangleAlert} size={16} />
                    <span>Incomplete measurement</span>
                  </chakra.small>
                )}
              </>
            ) : (
              history.length > 0 && <UtilityNavigation settings={settings} results={results} />
            )}
            {history.length > 0 && (
              <UtilityHistory
                versions={history.map((record) => ({
                  id: record.id,
                  date: record.startedAt,
                  state: record.state,
                  label:
                    record.input.task.kind === 'duplicates'
                      ? record.input.task.options.mode.replaceAll('_', ' ')
                      : record.input.task.kind === 'health'
                        ? record.input.task.mode.replaceAll('_', ' ')
                        : 'Storage usage',
                }))}
                selectedId={viewedJob?.id}
                onSelect={(id) => {
                  const record = history.find((item) => item.id === id);
                  if (record) void selectJob(record);
                }}
              />
            )}
            {jobsControl}
          </Box>
        </chakra.header>
      </PageHeader>
      <Box
        className="inspection-content"
        css={{
          overflow: 'auto',
          flex: '1',
          minHeight: '0',
          padding: '24px',
          '& > *': { maxWidth: section === 'Storage' ? 'none' : '1440px' },
          '& h2:not(:where(.duplicate-studio *, .storage-explorer *, .inspection-job *))': {
            fontSize: '18px',
            margin: '24px 0 12px',
          },
          '& h3:not(:where(.duplicate-studio *, .storage-explorer *))': { fontSize: '16px' },
          '& p:not(:where(.duplicate-studio *, .storage-explorer *))': {
            color: '{colors.fg.muted}',
          },
          '& label:not(:where(.duplicate-studio *, .storage-explorer *, .inspection-roots *, .inspection-choice-card, .inspection-choice-label))':
            {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: '8px',
              margin: '12px 0',
              fontSize: '13px',
            },
          "&\n  label:not(:where(.duplicate-studio *, .storage-explorer *)):has(> input[type='checkbox'])":
            { flexDirection: 'row', alignItems: 'center' },
          "&\n  input:not([type='checkbox']):not([type='radio']):not(\n    :where(.duplicate-studio *, .storage-explorer *)\n  )":
            {
              padding: '7px 10px',
              maxWidth: '100%',
              color: 'inherit',
              background: '{colors.bg}',
              border: '1px solid {colors.border}',
              borderRadius: 'var(--control-radius)',
            },
          '@media (max-width: 800px)': { padding: '16px' },
          '& :is(button, input, summary):focus-visible': {
            outline: '2px solid {colors.brand.solid}',
            outlineOffset: '3px',
          },
          "& input[type='checkbox']": { accentColor: '{colors.brand.solid}' },
          '& ::selection': { background: '{colors.brand.solid}', color: '{colors.bg}' },
        }}
      >
        {notice && (
          <Text role="status" mt="0" mb="4" fontSize="sm" maxW="68ch">
            {notice}
          </Text>
        )}
        {loading && <Text role="status">Loading saved scans…</Text>}
        {error && (section !== 'Storage' || !storageDetailsOpen) && (
          <Box
            role="alert"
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
          >
            <Text>{error}</Text>
            {failedResults && (
              <Button disabled={busy || loading} onClick={() => void retryResults()}>
                Retry loading results
              </Button>
            )}
            {!history.length && !loading && (
              <Button
                disabled={busy}
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setReload((value) => value + 1);
                }}
              >
                Retry loading scans
              </Button>
            )}
          </Box>
        )}
        {section === 'Storage' ? (
          <>
            {storageDetailsOpen ? (
              <InspectionDialog
                title="Storage measurement"
                onClose={() => {
                  setStorageDetailsOpen(false);
                  storageDetailsOpener.current?.focus();
                }}
              >
                {error && (
                  <Text
                    role="alert"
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
                  >
                    {error}
                  </Text>
                )}
                {versionLabel}
                {inspectionDetails}
              </InspectionDialog>
            ) : (
              !viewedJob && inspectionDetails
            )}
            {viewedJob && !storageDetailsOpen && progress}
            {viewedJob && report?.storage && files && (
              <StorageExplorer
                key={viewedJob.id}
                headerRef={storageHeader}
                jobId={viewedJob.id}
                summary={report.storage}
                volumes={report.volumes}
                roots={status.roots}
                firstPage={files}
              />
            )}
            {viewedJob && !report?.storage && !error && (
              <Text role="status">
                No storage observations available. Open Scan settings to review or rerun.
              </Text>
            )}
          </>
        ) : (
          inspectionDetails
        )}
      </Box>
    </Box>
  );
}

function PropertyControls({
  rules,
  onChange,
  disabled,
}: {
  rules: PropertyRules;
  onChange: (rules: PropertyRules) => void;
  disabled: boolean;
}) {
  return (
    <chakra.fieldset
      css={{
        '& .inspection-rule-options': { my: '3' },
        '& > label': { maxW: 'lg' },
        '& label': { cursor: 'pointer' },
      }}
    >
      <chakra.legend>Advanced candidate rules</chakra.legend>
      <InspectionChoiceCards
        label="Combination"
        value={rules.logic}
        choices={[
          {
            value: 'all',
            label: 'All selected criteria',
          },
          {
            value: 'any',
            label: 'Any selected criterion',
          },
        ]}
        disabled={disabled}
        onChange={(logic) => onChange({ ...rules, logic })}
      />
      <Box
        className="inspection-rule-options"
        css={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', alignItems: 'center' }}
      >
        {(
          ['filename', 'extension', 'size', 'modified', 'created', 'readonly', 'content'] as const
        ).map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={rules[key]}
              onChange={(event) => onChange({ ...rules, [key]: event.target.checked })}
            />
            {
              {
                filename: 'Base filename',
                extension: 'Extension',
                size: 'Logical size',
                modified: 'Filesystem modified time',
                created: 'Filesystem creation/birth time',
                readonly: 'Read-only attribute',
                content: 'Complete byte equality',
              }[key]
            }
          </label>
        ))}
      </Box>
      <Field.Root asChild unstyled>
        <label>
          <Field.Label asChild unstyled>
            <span>Date tolerance (milliseconds)</span>
          </Field.Label>
          <Input
            type="number"
            min="0"
            max="86400000"
            step="1"
            value={rules.toleranceMillis}
            onChange={(event) =>
              onChange({ ...rules, toleranceMillis: Number(event.target.value) })
            }
          />
        </label>
      </Field.Root>

      <label>
        <input
          type="checkbox"
          checked={rules.name.lowercase}
          onChange={(event) =>
            onChange({ ...rules, name: { ...rules.name, lowercase: event.target.checked } })
          }
        />
        Ignore letter case
      </label>
      <label>
        <input
          type="checkbox"
          checked={rules.name.unicodeNfc}
          onChange={(event) =>
            onChange({ ...rules, name: { ...rules.name, unicodeNfc: event.target.checked } })
          }
        />
        Normalize Unicode (NFC)
      </label>
      <label>
        <input
          type="checkbox"
          checked={rules.name.ignoreWhitespace}
          onChange={(event) =>
            onChange({ ...rules, name: { ...rules.name, ignoreWhitespace: event.target.checked } })
          }
        />
        Ignore whitespace
      </label>
      <Field.Root asChild unstyled>
        <label>
          <Field.Label asChild unstyled>
            <span>Literal characters to ignore</span>
          </Field.Label>
          <Input
            value={rules.name.ignoredCharacters}
            maxLength={128}
            onChange={(event) =>
              onChange({ ...rules, name: { ...rules.name, ignoredCharacters: event.target.value } })
            }
          />
        </label>
      </Field.Root>
      <UtilityDetails label="How matching works">
        Missing attributes and empty comparison keys are unknown. Dates use filesystem times,
        excluding EXIF and Unix ctime. Matching never renames files.
      </UtilityDetails>
    </chakra.fieldset>
  );
}
