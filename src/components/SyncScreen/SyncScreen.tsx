import { folderDisplayPath } from '@/utils/folder-display-path';
import { UtilityNavigation } from '@/components/UtilityNavigation';
import { UtilityTable, CompactColumn } from '@/components/UtilityTable';
import { focusUtilitySection } from '@/utils/focus-utility-section';
import { UtilityGroup } from '@/components/UtilityGroup';
import { LibraryFolder } from '@/components/LibraryLocation';
import { ArrowRight, ArrowDown } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { PageHeader } from '@/components/PageHeader';
import { Field, Box, Heading, List, Table, Text, chakra } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  ComparisonEntry,
  ComparisonCategory,
  ComparisonPage,
  ComparisonRun,
  CompareMode,
  DirectorySelection,
  LibraryStatus,
  SyncProfile,
} from '../../bindings';
import { errorMessage, libraryData, pickDirectory } from '../../ipc';
import { ComparisonPreviews } from '@/components/ComparisonPreviews';
import { SyncWorkflow } from '@/components/SyncWorkflow';
import { useCatalogSwitchState } from '../../backup/catalogSwitchState';
import { CatalogSwitchStopped } from '@/components/CatalogSwitchStopped';
import { UtilityDetails } from '@/components/UtilityDetails';
import { UtilityHistory } from '@/components/UtilityHistory';
import { formatScanDate } from '../../utils/format-scan-date';

type ComparisonSource = Pick<
  LibraryStatus['roots'][number],
  'id' | 'label' | 'displayPath' | 'availability'
>;
const categories: ComparisonCategory[] = [
  'source_only',
  'destination_only',
  'verified_equal',
  'appears_unchanged_unverified',
  'different_content',
  'destination_edited_since_last_run',
  'uncertain',
  'blocked',
];
const summaryKeys = {
  source_only: 'sourceOnly',
  destination_only: 'destinationOnly',
  verified_equal: 'verifiedEqual',
  appears_unchanged_unverified: 'appearsUnchangedUnverified',
  different_content: 'differentContent',
  destination_edited_since_last_run: 'destinationEditedSinceLastRun',
  uncertain: 'uncertain',
  blocked: 'blocked',
} as const;

export function SyncScreen(props: {
  status: LibraryStatus;
  catalogId?: string | null;
  navigationControl: ReactNode;
  jobsControl: ReactNode;
}) {
  const stopped = useCatalogSwitchState();
  return stopped ? <CatalogSwitchStopped state={stopped} /> : <SyncScreenContent {...props} />;
}

function SyncScreenContent({
  status,
  navigationControl,
  jobsControl,
}: {
  status: LibraryStatus;
  catalogId?: string | null;
  navigationControl: ReactNode;
  jobsControl: ReactNode;
}) {
  const [profiles, setProfiles] = useState<SyncProfile[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [rebindFrom, setRebindFrom] = useState<SyncProfile | undefined>();
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileRefresh, setProfileRefresh] = useState(0);
  const [controlsBusy, setControlsBusy] = useState(false);
  const [savedRuns, setSavedRuns] = useState<ComparisonRun[]>([]);
  useEffect(() => {
    let retired = false;
    void Promise.all([
      libraryData({ kind: 'backup_profiles' }, 'backup_profiles'),
      libraryData({ kind: 'backup_comparison_history' }, 'backup_comparison_history'),
    ])
      .then(([value, history]) => {
        if (retired) return;
        if (!Array.isArray(value))
          throw new Error('Comparison profiles could not be read. Retry profiles.');
        if (!Array.isArray(history))
          throw new Error('Scan history could not be read. Retry profiles.');
        setSavedRuns(history);
        setProfiles(value);
        const latest = history[0];
        if (latest?.profileId && value.some((item) => item.id === latest.profileId))
          setSelectedId((current) => current || latest.profileId!);
        setProfileError(null);
      })
      .catch((cause: unknown) => {
        if (!retired) setProfileError(errorMessage(cause));
      })
      .finally(() => {
        if (!retired) setProfileLoading(false);
      });
    return () => {
      retired = true;
    };
  }, [profileRefresh]);
  const profile = profiles.find((item) => item.id === selectedId);
  const registered = status.roots.find((root) => root.id === profile?.sourceRootId);
  const base: ComparisonSource | undefined = selectedId
    ? profile
      ? {
          id: profile.sourceRootId,
          label: profile.sourceLabel,
          displayPath: profile.sourceDisplayPath,
          availability: registered?.availability ?? 'unavailable',
        }
      : undefined
    : status.roots.find((root) => root.isBase);
  // Saved profiles retain their source even if the catalog base changes.
  return (
    <BackupWorkspace
      key={JSON.stringify([
        selectedId,
        base?.id,
        base?.displayPath,
        base?.availability,
        registered?.displayPath,
        rebindFrom?.id,
        savedRuns[0]?.id,
      ])}
      rebindFrom={rebindFrom}
      savedRuns={savedRuns}
      base={base}
      currentSourcePath={registered?.displayPath ?? base?.displayPath}
      profile={profile}
      onActivityChange={setControlsBusy}
      onProfileSaved={(value) => {
        setProfiles((previous) => [...previous, value]);
        setSelectedId(value.id);
        setRebindFrom(undefined);
      }}
      profileControls={
        <chakra.section aria-label="Saved comparisons">
          {(profiles.length > 0 || selectedId) && (
            <Field.Root asChild unstyled>
              <label>
                <Field.Label asChild unstyled>
                  <span>Saved comparison </span>
                </Field.Label>
                <NativeSelect
                  value={selectedId}
                  disabled={controlsBusy || profileLoading}
                  onChange={(event) => {
                    setSelectedId(event.target.value);
                    setRebindFrom(undefined);
                  }}
                >
                  <option value="">New comparison (current base library)</option>
                  {profiles.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.label} · {item.sourceLabel}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            </Field.Root>
          )}
          {profileLoading && <Text role="status">Loading saved comparisons…</Text>}
          {profileError && (
            <Text role="alert">
              {profileError}{' '}
              <Button
                disabled={controlsBusy}
                onClick={() => {
                  setProfileLoading(true);
                  setProfileRefresh((value) => value + 1);
                }}
              >
                Retry profiles
              </Button>
            </Text>
          )}
          {selectedId && !profile && !profileLoading && (
            <Text role="alert">
              The selected profile is unavailable. Choose another profile or explicitly start a new
              comparison.
            </Text>
          )}
          {profile && (
            <Button
              disabled={controlsBusy}
              onClick={() => {
                setRebindFrom(profile);
                setSelectedId('');
              }}
            >
              Review profile rebinding
            </Button>
          )}
          {profile && (
            <Text>
              Bound to root {profile.sourceRootId}. To change source or destination, choose New
              comparison and save a separate profile. Existing bindings are retained.
            </Text>
          )}
        </chakra.section>
      }
      navigationControl={navigationControl}
      jobsControl={jobsControl}
    />
  );
}

function BackupWorkspace({
  rebindFrom,
  savedRuns,
  base,
  currentSourcePath,
  profile,
  profileControls,
  onProfileSaved,
  onActivityChange,
  navigationControl,
  jobsControl,
}: {
  savedRuns: ComparisonRun[];
  rebindFrom: SyncProfile | undefined;
  base: ComparisonSource | undefined;
  currentSourcePath: string | undefined;
  profile: SyncProfile | undefined;
  profileControls: ReactNode;
  onProfileSaved: (profile: SyncProfile) => void;
  onActivityChange: (busy: boolean) => void;
  navigationControl: ReactNode;
  jobsControl: ReactNode;
}) {
  const [destination, setDestination] = useState<DirectorySelection | null>(null);
  const [mode, setMode] = useState<CompareMode>('verified');
  const [run, setRun] = useState<ComparisonRun | null>(null);
  const [backgroundRun, setBackgroundRun] = useState<ComparisonRun | null>(null);
  const [history, setHistory] = useState(savedRuns);
  const [historical, setHistorical] = useState(false);
  const settings = useRef<HTMLElement>(null);
  const results = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pinnedHistory = useRef(false);
  const [page, setPage] = useState<ComparisonPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState<ComparisonCategory | ''>('');
  const [selected, setSelected] = useState<ComparisonEntry | null>(null);
  const [requestBusy, setBusy] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const busy = requestBusy || transferBusy;
  const [profileLabel, setProfileLabel] = useState('');
  const [rebindReviewed, setRebindReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current += 1;
    };
  }, []);
  const comparing =
    backgroundRun?.state === 'comparing' ? backgroundRun : run?.state === 'comparing' ? run : null;
  const running = Boolean(comparing);
  const runId = comparing?.id;
  const profileId = profile?.id;
  useEffect(() => {
    onActivityChange(busy || running);
  }, [busy, running, onActivityChange]);
  useEffect(() => {
    let retired = false;
    const token = generation.current;
    void libraryData({ kind: 'backup_comparison_latest' }, 'backup_comparison_latest')
      .then(async (latest) => {
        if (retired || token !== generation.current) return;
        const matches = (value: ComparisonRun) =>
          value.sourceRootId === base?.id &&
          value.sourceDisplayPath === currentSourcePath &&
          value.profileId === profileId;
        const saved = savedRuns.find(matches);
        const current = latest && matches(latest) ? latest : null;
        if (saved) {
          setRun(saved);
          setHistorical(true);
          setMode(saved.mode);
        }
        if (current?.state === 'comparing') {
          setBackgroundRun(current);
          return;
        }
        const retained = current ?? saved;
        if (!retained) return;
        setRun(retained);
        setHistorical(!current);
        setMode(retained.mode);
        if (!profileId || base?.availability !== 'online') {
          setNotice(
            'Saved results are available. Reconnect the source and choose the destination to scan for changes.',
          );
          return;
        }
        const jobs = await libraryData(
          { kind: 'backup_sync', request: { kind: 'list' } },
          'backup_sync',
        );
        if (retired || token !== generation.current) return;
        if (jobs.kind !== 'jobs')
          throw new Error(
            'Safe-copy activity could not be checked. Scan again after reviewing Activity.',
          );
        if (
          jobs.data.some((job) =>
            [
              'queued',
              'running',
              'paused',
              'cancel_requested',
              'needs_review',
              'needs_recovery',
              'failed',
              'canceled',
              'completed_partial',
            ].includes(job.state),
          )
        ) {
          setNotice(
            'Saved results are available. Review the existing transfer before scanning again.',
          );
          return;
        }
        const next = await libraryData(
          { kind: 'backup_profile_compare', profile_id: profileId, mode: retained.mode },
          'backup_comparison',
        );
        if (retired || token !== generation.current) return;
        if (!matches(next))
          throw new Error('Comparison identity changed. Review this profile again.');
        setBackgroundRun(next);
        setHistorical(true);
        setNotice(
          'Checking for changes in the background. Your saved comparison stays available; no files are copied.',
        );
      })
      .catch((cause: unknown) => {
        if (!retired && token === generation.current) {
          setNotice(null);
          setError(errorMessage(cause));
        }
      });
    return () => {
      retired = true;
    };
    // Draft changes do not restart reconciliation. Scope changes remount this workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base?.id, currentSourcePath, profileId]);
  useEffect(() => {
    if (!runId || !running) return;
    let retired = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await libraryData(
          { kind: 'backup_comparison', run_id: runId },
          'backup_comparison',
        );
        if (retired) return;
        if (next.id !== runId || next.sourceRootId !== base?.id || next.profileId !== profileId)
          throw new Error('Comparison identity changed. Start a fresh comparison.');
        if (next.state === 'comparing') {
          setBackgroundRun(next);
          timer = setTimeout(() => void poll(), 500);
        } else {
          setBackgroundRun(null);
          setHistory((previous) =>
            [next, ...previous.filter((item) => item.id !== next.id)].slice(0, 32),
          );
          setNotice(
            ['failed', 'canceled', 'incomplete'].includes(next.state)
              ? 'The latest scan is incomplete. Review its outcome in history; previous results remain available.'
              : 'Latest scan finished. Earlier versions remain available in history.',
          );
          // Retire the live placeholder even on failure. Keep a different, pinned report intact.
          if (
            !pinnedHistory.current &&
            (run?.id === next.id || !['failed', 'canceled'].includes(next.state))
          ) {
            setRun(next);
            setHistorical(false);
            setPage(null);
            setOffset(0);
            setSelected(null);
          }
        }
      } catch (cause) {
        if (!retired) {
          setError(errorMessage(cause));
          timer = setTimeout(() => void poll(), 2000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 250);
    return () => {
      retired = true;
      clearTimeout(timer);
    };
  }, [runId, running, base?.id, profileId, run?.id]);

  useEffect(() => {
    if (!run || run.state === 'comparing' || run.state === 'failed' || run.state === 'canceled')
      return;
    let retired = false;
    void libraryData(
      { kind: 'backup_comparison_page', run_id: run.id, offset, ...(category ? { category } : {}) },
      'backup_comparison_page',
    )
      .then((next) => {
        if (!retired) {
          if (next.runId !== run.id) {
            setError('Comparison page identity changed. Recompare.');
            return;
          }
          setPage(next);
        }
      })
      .catch((cause: unknown) => {
        if (!retired) setError(errorMessage(cause));
      });
    return () => {
      retired = true;
    };
  }, [run, running, offset, category]);

  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      if (alive.current) setError(errorMessage(cause));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  function retire() {
    generation.current += 1;
    pinnedHistory.current = false;
    setHistorical(false);
    setRun(null);
    setPage(null);
    setOffset(0);
    setCategory('');
    setSelected(null);
  }

  const totals = run?.summary;
  return (
    <>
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
            Sync
          </Heading>
          <Box
            className="header-actions"
            css={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            {(comparing || run) && <UtilityNavigation settings={settings} results={results} />}
            {history.some(
              (item) => item.sourceRootId === base?.id && item.profileId === profileId,
            ) && (
              <UtilityHistory
                versions={history
                  .filter((item) => item.sourceRootId === base?.id && item.profileId === profileId)
                  .map((item) => ({
                    id: item.id,
                    date: item.startedAt,
                    state: item.state,
                    label: `${item.mode === 'verified' ? 'Verified' : 'Quick'} comparison · ${item.entries} entries`,
                  }))}
                selectedId={run?.id}
                disabled={transferBusy}
                onSelect={(id) => {
                  const version = history.find((item) => item.id === id);
                  if (version) {
                    pinnedHistory.current = true;
                    setRun(version);
                    requestAnimationFrame(() => focusUtilitySection(results.current));
                    setHistorical(true);
                    setPage(null);
                    setSelected(null);
                    setOffset(0);
                  }
                }}
              />
            )}
            {jobsControl}
          </Box>
        </chakra.header>
      </PageHeader>
      <Box
        className="backup-workspace"
        css={{
          padding: '24px',
          overflow: 'auto',
          '& > p': { color: '{colors.fg.muted}' },
          '& select': { maxWidth: '100%' },
          '& input': { maxWidth: '100%' },
          containerType: 'inline-size',
          '& .backup-operation > h2': { fontSize: 'lg', fontWeight: 600, margin: 0 },
          '& .backup-operation > p': { maxWidth: '66ch', lineHeight: 1.55, color: 'fg.secondary' },
          '& .comparison-rows .backup-controls': {
            display: 'flex',
            alignItems: 'center',
            gap: '4',
            px: '5',
            py: '4',
            flexWrap: 'wrap',
            '& > label': {
              display: 'grid',
              gridTemplateColumns: 'minmax(10rem,1fr) minmax(0,19rem)',
              gap: '4',
              flex: '1 1 18rem',
              minWidth: 0,
              alignItems: 'center',
              fontWeight: 500,
            },
            '& > label > :is(input, select)': { width: '100%', minWidth: 0 },
            '& > button': { minWidth: '13.5rem' },
            '@container (max-width: 690px)': {
              alignItems: 'end',
              gap: '3',
              '& > label': { gridTemplateColumns: 'minmax(0,1fr)', gap: '2', flexBasis: '13rem' },
              '& > button': { minWidth: 0 },
            },
          },
          '& [aria-label="Comparison review"] > .backup-controls': {
            display: 'flex',
            alignItems: 'center',
            gap: '3',
            mt: '4',
          },
          flex: '1',
          minHeight: '0',
          '& > *': { maxWidth: '55rem', mx: 'auto' },
          '& > [aria-label="Comparison settings"]': { pt: '4' },
          '& > [aria-label="Comparison review"]': { maxWidth: '80rem' },
          '& > .backup-operation:has(.backup-decision), & > .backup-operation:has(table)': {
            maxWidth: '80rem',
          },
          '& > p, & :where(details, .backup-scope, .backup-entry-details) > p:not(.backup-path)': {
            maxWidth: '72ch',
            lineHeight: '1.6',
            overflowWrap: 'anywhere',
          },
          "& > [aria-label='Saved comparisons']:not(:empty)": {
            maxWidth: '55rem',
            marginBottom: '16px',
          },
          "& > [aria-label='Saved comparisons'] label": {
            display: 'grid',
            gap: '8px',
            minWidth: '0',
            margin: '0',
          },
          '@media (max-width: 760px)': { paddingInline: '16px' },
        }}
      >
        {profileControls}
        {notice && <Text role="status">{notice}</Text>}
        <chakra.section ref={settings} tabIndex={-1} aria-label="Comparison settings">
          {rebindFrom && (
            <chakra.section aria-label="Profile rebinding review">
              <Heading as="h2" unstyled>
                Review the new source and destination
              </Heading>
              <Text
                className="backup-path"
                css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
              >
                Previous source: {rebindFrom.sourceLabel} ·{' '}
                {folderDisplayPath(rebindFrom.sourceDisplayPath)} · {rebindFrom.sourceRootId}
              </Text>
              <Text
                className="backup-path"
                css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
              >
                Previous destination: {folderDisplayPath(rebindFrom.destinationDisplayPath)}
              </Text>
              <Text>
                The folders below show the current base and newly selected destination. The previous
                profile and historical observations are retained. A fresh comparison is required; no
                destination content is adopted or removed.
              </Text>
              <label>
                <input
                  type="checkbox"
                  checked={rebindReviewed}
                  onChange={(event) => setRebindReviewed(event.target.checked)}
                />
                I reviewed the previous and new source/destination bindings
              </label>
            </chakra.section>
          )}
          <Heading as="h2" unstyled m={0} mb="4" fontWeight={600} fontSize="lg">
            Folder pair
          </Heading>
          <Box
            className="backup-scope"
            css={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)',
              gap: '3',
              alignItems: 'stretch',
              '& > section': {
                minW: 0,
                bg: 'accent.subtle',
                p: '5',
                borderRadius: 'panel',
                alignContent: 'center',
                '&:last-child': { bg: 'lavender.subtle' },
                display: 'grid',
                gridTemplateColumns: 'auto minmax(0,1fr)',
                columnGap: '4',
                rowGap: '1',
                alignItems: 'center',
                overflowWrap: 'anywhere',
              },
              '& section > svg': { gridRow: '1 / span 3', alignSelf: 'center' },
              '& section > :not(svg)': { gridColumn: 2 },
              '& h3': { m: 0, fontSize: 'sm', color: 'fg.secondary', fontWeight: 500 },
              '& p': { fontSize: 'sm', color: 'fg.secondary', m: 0 },
              '& .backup-path': { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
              '& > svg': { color: 'brand.solid', alignSelf: 'center' },
              '& > .down': { display: 'none' },
              '& button': { justifySelf: 'start', mt: '1' },
              '@container (max-width:640px)': {
                gridTemplateColumns: 'minmax(0,1fr)',
                gap: '2',
                '& > section': { p: '4' },
                '& > .right': { display: 'none' },
                '& > .down': { display: 'block', ms: '3' },
              },
            }}
          >
            <chakra.section aria-label="Fixed source library">
              <LibraryFolder empty={base?.availability !== 'online'} />
              <Heading as="h3" unstyled>
                Source library
              </Heading>
              <strong>{base?.label ?? 'No base library configured'}</strong>
              <Text className="backup-path">{folderDisplayPath(base?.displayPath ?? '')}</Text>
              <Text>{base?.availability ?? 'unavailable'} · All regular files</Text>
            </chakra.section>
            <AppIcon icon={ArrowRight} className="right" size={22} />
            <AppIcon icon={ArrowDown} className="down" size={22} />
            <chakra.section aria-label="Comparison destination">
              <LibraryFolder archive empty={!profile && !destination} />
              <Heading as="h3" unstyled>
                Destination
              </Heading>
              {(profile || destination) && (
                <Text
                  className="backup-path"
                  css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
                >
                  {folderDisplayPath(
                    profile?.destinationDisplayPath ?? destination?.displayPath ?? '',
                  )}
                </Text>
              )}
              {!profile && (
                <Button
                  bg="bg.canvas"
                  color="brand.solid"
                  borderColor="brand.solid"
                  borderRadius="2rem"
                  whiteSpace="normal"
                  h="auto"
                  textAlign="start"
                  _hover={{ bg: 'accent.subtle', borderColor: 'brand.solid' }}
                  disabled={busy || running || !base || Boolean(profile)}
                  onClick={() =>
                    void action(async () => {
                      const token = ++generation.current;
                      const selected = await pickDirectory();
                      if (alive.current && token === generation.current && selected) {
                        retire();
                        setDestination(selected);
                        setRebindReviewed(false);
                      }
                    })
                  }
                >
                  Choose destination
                </Button>
              )}
            </chakra.section>
          </Box>
          <Heading as="h2" unstyled m={0} mt="8" mb="4" fontWeight={600} fontSize="lg">
            Comparison
          </Heading>
          <UtilityGroup className="comparison-rows" mb="2">
            <Box className="backup-controls">
              <Field.Root asChild unstyled>
                <label>
                  <Field.Label asChild unstyled>
                    <span>Comparison method</span>
                  </Field.Label>
                  <NativeSelect
                    value={mode}
                    disabled={busy || running}
                    onChange={(event) => {
                      retire();
                      setMode(event.target.value as CompareMode);
                    }}
                  >
                    <option value="verified">Verified · Compare file contents</option>
                    <option value="quick">Quick · Skip file contents</option>
                  </NativeSelect>
                </label>
              </Field.Root>
              <Button
                className="primary"
                disabled={
                  busy ||
                  running ||
                  !(profile || destination?.identityAvailable) ||
                  base?.availability !== 'online'
                }
                onClick={() =>
                  void action(async () => {
                    if ((!destination && !profile) || !base) return;
                    retire();
                    const token = generation.current;
                    const result = await libraryData(
                      profile
                        ? { kind: 'backup_profile_compare', profile_id: profile.id, mode }
                        : { kind: 'backup_compare_start', selection_id: destination!.id, mode },
                      'backup_comparison',
                    );
                    if (!alive.current || token !== generation.current) return;
                    if (result.sourceRootId !== base.id || result.profileId !== profileId)
                      throw new Error('The base library changed. Reopen Sync and compare again.');
                    setRun(result);
                    setBackgroundRun(result.state === 'comparing' ? result : null);
                    requestAnimationFrame(() => focusUtilitySection(results.current));
                  })
                }
              >
                Compare
              </Button>
            </Box>
            {!profile && (
              <Box className="backup-controls">
                <Field.Root asChild unstyled>
                  <label>
                    <Field.Label asChild unstyled>
                      <span>Comparison profile name </span>
                    </Field.Label>
                    <Input
                      placeholder="Optional"
                      value={profileLabel}
                      maxLength={80}
                      disabled={busy || running}
                      onChange={(event) => setProfileLabel(event.target.value)}
                    />
                  </label>
                </Field.Root>
                <Button
                  disabled={
                    busy ||
                    running ||
                    !destination?.identityAvailable ||
                    !profileLabel.trim() ||
                    Boolean(rebindFrom && !rebindReviewed) ||
                    base?.availability !== 'online'
                  }
                  onClick={() =>
                    void action(async () => {
                      if (!destination || !base) return;
                      const token = generation.current;
                      const value = await libraryData(
                        rebindFrom
                          ? {
                              kind: 'backup_profile_rebind',
                              prior_id: rebindFrom.id,
                              selection_id: destination.id,
                              label: profileLabel,
                              reviewed: rebindReviewed,
                            }
                          : {
                              kind: 'backup_profile_save',
                              selection_id: destination.id,
                              label: profileLabel,
                            },
                        'backup_profile',
                      );
                      if (!alive.current || token !== generation.current) return;
                      if (value.sourceRootId !== base.id)
                        throw new Error(
                          'The base library changed. Choose the destination and review the new source again.',
                        );
                      onProfileSaved(value);
                    })
                  }
                >
                  Save comparison profile
                </Button>
              </Box>
            )}
          </UtilityGroup>
          <UtilityDetails label="What gets compared">
            <Text>
              Comparing leaves both folders unchanged. The source includes hidden files, sidecars
              and unknown formats. Only the Stillharbour dataset is checked at the destination.
            </Text>
            <Text>
              Saving a profile remembers the folder pair. Copying requires a separate review and
              keeps destination-only files.
            </Text>
          </UtilityDetails>
        </chakra.section>
        {!base && <Text role="status">Configure a base library before comparing.</Text>}
        {base && base.availability !== 'online' && (
          <Text role="status">
            The source is unavailable. It is not an empty library; reconnect it before comparing.
          </Text>
        )}
        {destination && !destination.identityAvailable && (
          <Text role="alert">
            This destination cannot supply the required native identity. Choose a different folder.
          </Text>
        )}
        {error && (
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
        )}
        {(run || comparing) && (
          <chakra.section
            aria-label={run && run.state !== 'comparing' ? 'Comparison review' : undefined}
            ref={results}
            tabIndex={-1}
            css={{
              borderTop: '1px solid {colors.border}',
              pt: '5',
              mt: '8',
              '& > h3': {
                m: 0,
                fontSize: 'lg',
                fontWeight: 600,
                _firstLetter: { textTransform: 'uppercase' },
              },
              '& > p': {
                my: '2',
                maxWidth: '66ch',
                fontSize: 'sm',
                lineHeight: 1.55,
                color: 'fg.secondary',
                overflowWrap: 'anywhere',
              },
              '& > .backup-path': { maxWidth: 'none', color: 'fg' },
              '& > label': {
                display: 'grid',
                gap: '2',
                my: '4',
                maxWidth: 'md',
                fontSize: 'sm',
                fontWeight: 500,
              },
            }}
          >
            {comparing && (
              <chakra.section
                aria-label="Background comparison"
                display="flex"
                gap="3"
                alignItems="center"
                flexWrap="wrap"
                py="3"
                borderBottomWidth="1px"
                borderColor="border"
              >
                <Box flex="1 1 15rem">
                  <Text role="status" m="0">
                    {comparing.message}
                  </Text>
                  <Text color="fg.muted" fontSize="sm" m="0">
                    {comparing.entries.toLocaleString()}{' '}
                    {comparing.entries === 1 ? 'entry' : 'entries'} observed · {comparing.bytesRead}{' '}
                    content bytes read
                  </Text>
                  <chakra.progress
                    display="block"
                    w="full"
                    mt="2"
                    aria-label="Background comparison in progress"
                  />
                </Box>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      await libraryData(
                        { kind: 'backup_compare_cancel', run_id: comparing.id },
                        'backup_comparison',
                      );
                    })
                  }
                >
                  Cancel comparison
                </Button>
              </chakra.section>
            )}
            {run && run.state !== 'comparing' && (
              <>
                <Box
                  display="flex"
                  gap="3"
                  alignItems="baseline"
                  justifyContent="space-between"
                  flexWrap="wrap"
                >
                  <Heading
                    as="h3"
                    unstyled
                    m="0"
                    fontSize="lg"
                    fontWeight={600}
                    _firstLetter={{ textTransform: 'uppercase' }}
                  >
                    {run.state.replaceAll('_', ' ')}
                  </Heading>
                  <Text as="span" color="fg.secondary" fontSize="sm">
                    Showing scan from {formatScanDate(run.startedAt)}
                    {historical ? ' · Historical version · Scan again before copying.' : ''}
                  </Text>
                </Box>

                <Text role="status">{run.message}</Text>
                <Text
                  className="backup-path"
                  css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
                >
                  Dataset: {folderDisplayPath(run.datasetDisplayPath)}
                </Text>
                <UtilityDetails label="Comparison details">
                  <Text>
                    {run.historyMessage} Prior observation: {run.baselineId ?? 'none'}
                  </Text>
                  <Text>
                    {run.entries.toLocaleString()} {run.entries === 1 ? 'entry' : 'entries'} ·{' '}
                    {run.bytesRead} bytes read
                  </Text>
                  <Text>
                    Modified times use filesystem timestamps in UTC. Precision varies. Reviews
                    expire on restart or a new comparison.
                  </Text>
                </UtilityDetails>
                {totals && (
                  <List.Root
                    unstyled
                    aria-label="Comparison totals"
                    className="backup-totals"
                    css={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit,minmax(min(13rem,100%),1fr))',
                      columnGap: '5',
                      rowGap: '2',
                      p: 0,
                      my: '4',
                      listStyle: 'none',
                      '& li': {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'start',
                        gap: '2',
                        borderBottom: '1px solid {colors.border}',
                        py: '2',
                        fontSize: 'sm',
                        color: 'fg.secondary',
                      },
                      '& strong': {
                        fontVariantNumeric: 'tabular-nums',
                        color: 'fg',
                        fontSize: 'md',
                      },
                    }}
                  >
                    {categories
                      .filter((finding) => totals[summaryKeys[finding]] > 0)
                      .map((finding) => (
                        <List.Item unstyled key={finding}>
                          <span>{finding.replaceAll('_', ' ')}</span>{' '}
                          <strong>{totals[summaryKeys[finding]]}</strong>
                        </List.Item>
                      ))}
                  </List.Root>
                )}
                {run.issues.length > 0 && (
                  <details open>
                    <summary>Issues ({run.issues.length}; first 200 shown)</summary>
                    <List.Root unstyled>
                      {run.issues.map((issue, index) => (
                        <List.Item unstyled key={index}>
                          {issue.side && `${issue.side}: `}
                          <Text
                            as="span"
                            className="backup-path"
                            css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
                          >
                            {folderDisplayPath(issue.displayPath)}
                          </Text>
                          : {issue.message}
                        </List.Item>
                      ))}
                    </List.Root>
                  </details>
                )}
                {run.state !== 'failed' && run.state !== 'canceled' && (
                  <Field.Root asChild unstyled>
                    <label>
                      <Field.Label asChild unstyled>
                        <span>Finding filter </span>
                      </Field.Label>
                      <NativeSelect
                        value={category}
                        onChange={(event) => {
                          setPage(null);
                          setSelected(null);
                          setOffset(0);
                          setCategory(event.target.value as ComparisonCategory | '');
                        }}
                      >
                        <option value="">All findings</option>
                        {categories.map((finding) => (
                          <option key={finding} value={finding}>
                            Show {finding.replaceAll('_', ' ')}
                            {totals ? ' (' + totals[summaryKeys[finding]] + ')' : ''}
                          </option>
                        ))}
                      </NativeSelect>
                    </label>
                  </Field.Root>
                )}
                {page && (
                  <>
                    {page.entries.length === 0 ? (
                      <Text role="status">
                        {category ? 'No findings match this filter.' : 'No comparison entries.'}
                      </Text>
                    ) : (
                      <ComparisonTable
                        entries={page.entries}
                        selectedId={selected?.id}
                        disabled={busy}
                        onSelect={setSelected}
                      />
                    )}
                    {selected && (
                      <chakra.section
                        aria-label="Entry details"
                        className="backup-entry-details"
                        css={{
                          border: '1px solid {colors.border}',
                          padding: '16px',
                          marginBlock: '16px',
                          '& dd': { overflowWrap: 'anywhere' },
                          '& img': {
                            width: '100%',
                            height: 'auto',
                            objectFit: 'contain',
                            maxHeight: '512px',
                          },
                        }}
                      >
                        <Heading
                          as="h4"
                          unstyled
                          className="backup-path"
                          css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
                        >
                          {folderDisplayPath(selected.displayPath)}
                        </Heading>
                        <Text>
                          {selected.category.replaceAll('_', ' ')} ·{' '}
                          {selected.proposal.replaceAll('_', ' ')}
                        </Text>
                        <Text>{selected.evidence}</Text>
                        <Text>
                          Potential same-stem companions (up to 32; each retains its own evidence):{' '}
                          {selected.companions?.join(' · ') || 'none displayed'}. Name association
                          does not prove bundle completeness or redundancy.
                        </Text>
                        <dl>
                          {(['source', 'destination'] as const).map((side) => (
                            <Box key={side}>
                              <dt>{side === 'source' ? 'Source' : 'Destination'}</dt>
                              <dd>
                                {selected[`${side}Kind`] ??
                                  'Not observed; absence is established only by a complete inventory'}{' '}
                                · {selected[`${side}Bytes`] ?? 'unknown'} bytes ·{' '}
                                {selected[`${side}Modified`] ?? 'unknown modified time'}
                              </dd>
                            </Box>
                          ))}
                        </dl>
                        <Text>
                          Observed metadata and comparison evidence only. This review does not
                          establish companion completeness, metadata fidelity or recovery.
                        </Text>
                        {!historical && !running && (
                          <ComparisonPreviews
                            key={`${run.id}:${selected.id}`}
                            runId={run.id}
                            entryId={selected.id}
                          />
                        )}
                        <Button onClick={() => setSelected(null)}>Close entry details</Button>
                      </chakra.section>
                    )}
                    {(offset > 0 || page.nextOffset !== null) && (
                      <Box className="backup-controls">
                        <Button
                          disabled={offset === 0}
                          onClick={() => {
                            setPage(null);
                            setSelected(null);
                            setOffset(Math.max(0, offset - 200));
                          }}
                        >
                          Previous
                        </Button>
                        <Text as="span">
                          Entries {page.entries.length ? offset + 1 : 0}–
                          {offset + page.entries.length}
                          {page.total !== undefined && ` of ${page.total}`}
                        </Text>
                        <Button
                          disabled={page.nextOffset === null}
                          onClick={() => {
                            setPage(null);
                            setSelected(null);
                            setOffset(page.nextOffset ?? 0);
                          }}
                        >
                          Next
                        </Button>
                      </Box>
                    )}
                  </>
                )}
              </>
            )}
          </chakra.section>
        )}
        <SyncWorkflow
          key={historical || running ? 'no-comparison' : (run?.id ?? 'no-comparison')}
          run={historical || running ? null : run}
          selected={selected}
          onActivityChange={setTransferBusy}
        />
      </Box>
    </>
  );
}

function ComparisonTable({
  entries,
  selectedId,
  disabled,
  onSelect,
}: {
  entries: ComparisonEntry[];
  selectedId: string | undefined;
  disabled: boolean;
  onSelect: (entry: ComparisonEntry) => void;
}) {
  return (
    <UtilityTable
      className="backup-table"
      css={{
        '& td button': { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left' },
        overflow: 'auto',
        maxHeight: '60vh',
        '& table': {
          width: '100%',
          minWidth: '52rem',
          borderCollapse: 'collapse',
          textAlign: 'left',
          fontSize: 'sm',
          lineHeight: 1.5,
        },
        '& caption': { textAlign: 'start', pb: '3', fontWeight: 600 },
        '& tr:has([aria-pressed=true]), & tbody tr:hover': { bg: 'bg.panel' },
        '& th': {
          padding: '12px',
          borderBottom: '1px solid {colors.border}',
          verticalAlign: 'top',
          position: 'sticky',
          top: '0',
          background: '{colors.bg.panel}',
        },
        '& td': {
          padding: '12px',
          borderBottom: '1px solid {colors.border}',
          verticalAlign: 'top',
        },
        '& td:first-child': { minWidth: '160px', maxWidth: '320px' },
      }}
    >
      <Table.Root unstyled>
        <Table.Caption unstyled srOnly data-hidden="">
          Comparison findings and proposed actions
        </Table.Caption>
        <Table.Header unstyled>
          <Table.Row unstyled>
            <Table.ColumnHeader unstyled>Relative path</Table.ColumnHeader>
            <Table.ColumnHeader unstyled>Source bytes / modified (UTC)</Table.ColumnHeader>
            <Table.ColumnHeader unstyled>Destination bytes / modified (UTC)</Table.ColumnHeader>
            <Table.ColumnHeader unstyled>Finding</Table.ColumnHeader>
            <Table.ColumnHeader unstyled>Proposed action / evidence</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body unstyled>
          {entries.map((entry) => (
            <Table.Row unstyled key={entry.id}>
              <Table.Cell
                unstyled
                className="backup-path"
                css={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
              >
                <Button
                  disabled={disabled}
                  aria-pressed={selectedId === entry.id}
                  onClick={() => onSelect(entry)}
                >
                  {folderDisplayPath(entry.displayPath)}
                </Button>
              </Table.Cell>
              <Table.Cell unstyled>
                <CompactColumn>Source · bytes / UTC</CompactColumn>
                {entry.sourceBytes ?? '—'}
                <br />
                {entry.sourceModified ?? 'unknown'}
              </Table.Cell>
              <Table.Cell unstyled>
                <CompactColumn>Destination · bytes / UTC</CompactColumn>
                {entry.destinationBytes ?? '—'}
                <br />
                {entry.destinationModified ?? 'unknown'}
              </Table.Cell>
              <Table.Cell unstyled>
                <CompactColumn>Finding</CompactColumn>
                {entry.category.replaceAll('_', ' ')}
              </Table.Cell>
              <Table.Cell unstyled>
                <CompactColumn>Proposed action</CompactColumn>
                {entry.proposal.replaceAll('_', ' ')}
                <Text>{entry.evidence}</Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </UtilityTable>
  );
}
