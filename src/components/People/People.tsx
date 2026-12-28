import { Box, Flex, Heading, Text, Image, Stack } from '@chakra-ui/react';
import { ArrowLeft, CircleCheck, RotateCcw, ScanFace, ShieldCheck } from 'lucide-react';
import { ScanBanner } from '@/components/PreparationBanner';
import { ScanProgressTrack } from '@/components/ScanJobProgress';
import { Activity, useId, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import { AppIcon } from '@/components/AppIcon';
import { isTauri } from '@tauri-apps/api/core';
import type { LibraryRoot, PeopleCheckpoint } from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import {
  scanPeople,
  waitForScanSlot,
  releaseScanSlot,
  checkpointScan,
  photoCount,
  type Progress,
  type Results,
  type Group,
  addFaces,
  applyEdit,
  type PersonEdit,
} from './scan';
import portraits from './components/people-art.svg';
import { ScanScope } from './components/ScanScope';
import { faceScanProgress, useReportFaceScan } from './face-scan-activity';
import { GroupPicker } from './components/Gallery';
import type { ActivityState } from '@/bindings';
import { Review } from './components/Review';
import { useHiddenPeople } from './hidden-people';

const filters = ['All', 'Unnamed', 'Named', 'Hidden'] as const;
type GroupFilter = (typeof filters)[number];

export function People({
  active = true,
  queueState,
  catalogId,
  roots,
  onRefresh,
}: {
  active?: boolean;
  queueState?: ActivityState | undefined;
  catalogId?: string | null | undefined;
  roots: LibraryRoot[];
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<GroupFilter>('All');
  const [scope, setScope] = useState('');
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'queued' | 'running'>('idle');
  const scanning = phase !== 'idle';
  const waiting = phase === 'requesting' || phase === 'queued';
  const [results, setResults] = useState<Results | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedId, setSelected] = useState<Group['id'] | null>(null);
  const visibility = useHiddenPeople(catalogId);
  const [merging, setMerging] = useState<Group['id'][]>([]);
  const visibleGroups = visibility.partition(groups, false);
  const hiddenGroups = visibility.partition(groups, true);
  const selected = visibleGroups.find((group) => group.id === selectedId);
  const [offset, setOffset] = useState(0);
  const [lastIndex, setLastIndex] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const scan = useRef<AbortController | null>(null);
  const report = useReportFaceScan();
  const [recovery, setRecovery] = useState<PeopleCheckpoint | null>(null);
  const [checking, setChecking] = useState(isTauri);
  const protectReview = phase === 'running' || saving;
  useEffect(() => {
    if (!checking) return;
    let current = true;
    void libraryData({ kind: 'read_people_scan' }, 'people_scan')
      .then((point) => {
        if (current) setRecovery(point);
      })
      .catch((cause) => {
        if (current) setError(errorMessage(cause));
      })
      .finally(() => {
        if (current) setChecking(false);
      });
    return () => {
      current = false;
    };
  }, [checking]);
  useEffect(
    () => () => {
      scan.current?.abort();
      scan.current = null;
      report(null);
    },
    [report],
  );
  useEffect(() => {
    if (!protectReview) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [protectReview]);

  function setVisibility(chosen: Group[], hide: boolean) {
    if (!visibility.update(chosen, hide)) {
      setError('Could not save hidden people on this computer. Check local storage and try again.');
      return;
    }
    setSelected(null);
    setMerging([]);
    setError('');
    setFilter('All');
    setLastIndex(0);
    setNotice(
      hide
        ? 'Hidden from People on this computer. Use Hidden to show these matches again.'
        : 'Shown in People again.',
    );
  }

  async function discard() {
    try {
      await checkpointScan(null);
      setRecovery(null);
      setResults(null);
      setGroups([]);
      setNotice('');
      setError('');
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  async function start(cursor: string | null, resume: PeopleCheckpoint | null = null) {
    if (scan.current || checking) return;
    const controller = new AbortController();
    scan.current = controller;
    setError('');
    setNotice('');
    // A single displayed folder is the requested scope, even if another
    // root is registered while this request waits behind a file scan.
    const rootId = resume
      ? resume.rootId
      : scope || (!cursor && roots.length === 1 ? roots[0]!.id : null);
    const startOffset = resume?.offset ?? (cursor ? offset + (results?.progress.checked ?? 0) : 0);
    const task = {
      startedAt: new Date().toISOString(),
      scope: rootId
        ? (roots.find((root) => root.id === rootId)?.label ?? 'Selected folder')
        : 'All library folders',
      offset: startOffset,
    };
    const cancel = () => controller.abort('cancelled');
    let progress: Progress | null = null;
    let failure = '';
    let more = false;
    function transition(state: 'requesting' | 'queued' | 'running') {
      setPhase(state);
      report({ ...task, state, progress, cancel });
    }
    function fail(cause: unknown) {
      failure = errorMessage(cause);
      setError(failure);
    }
    transition('requesting');
    let slot: string | undefined;
    let started = false;
    try {
      slot = await waitForScanSlot(controller.signal, () => transition('queued'));
      if (controller.signal.aborted) return;
      started = true;
      transition('running');
      setOffset(startOffset);
      setScope(rootId ?? '');
      setRecovery(null);
      setLastIndex(0);
      setFilter('All');
      setResults(null);
      setGroups([]);
      const data = await scanPeople(
        rootId,
        cursor,
        controller.signal,
        (current, faces) => {
          if (controller.signal.aborted) return;
          progress = current;
          report({ ...task, state: 'running', progress, cancel });
          setResults({ progress: current, next: null });
          if (faces.length) setGroups((prior) => addFaces(prior, faces));
        },
        startOffset,
        resume,
      );
      if (!controller.signal.aborted) {
        progress = data.progress;
        more = Boolean(data.next);
        setResults(data);
        await checkpointScan(null);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        fail(cause);
        setChecking(isTauri());
      }
    } finally {
      if (started && controller.signal.reason === 'cancelled') {
        await checkpointScan(null).catch(fail);
      }
      if (slot) await releaseScanSlot(slot).catch(fail);
      if (scan.current === controller) {
        scan.current = null;
        setPhase('idle');
        report(
          failure
            ? { ...task, progress, state: 'failed', error: failure }
            : {
                ...task,
                progress,
                state: controller.signal.aborted ? 'cancelled' : more ? 'batch' : 'completed',
              },
        );
        if (started && controller.signal.aborted) setNotice('Scan cancelled.');
      }
    }
  }

  function saved(edit: PersonEdit) {
    setGroups((prior) => applyEdit(prior, edit));
    setMerging([]);
    setSelected(null);
    if (filter !== 'All') setLastIndex(0);
    setFilter('All');
    setNotice(
      edit.name
        ? `Tagged ${photoCount(edit.faces.length)} with “${edit.name}”. Find them in Albums / Tags.`
        : `Removed “${edit.previous}” from ${photoCount(edit.faces.length)}.`,
    );
    void onRefresh().catch((cause) =>
      setError('Tags saved. Could not refresh the library. ' + errorMessage(cause)),
    );
  }

  // Only hide the view. The scan and its cleanup belong to the open catalog.
  if (!active && !results) return null;
  const page = (
    <Flex
      direction="column"
      flex="1"
      minH="0"
      minW="0"
      css={{ containerType: 'inline-size', containerName: 'people', '& p': { marginBlock: 0 } }}
    >
      <PageHeader>
        <Flex as="header" className="toolbar" borderBottom="1px solid" borderColor="border">
          <Heading as="h1">People</Heading>
          {!selected && !scanning && results && (
            <Button disabled={checking} onClick={() => void discard()}>
              <AppIcon icon={RotateCcw} size={16} />
              Clear results
            </Button>
          )}
        </Flex>
      </PageHeader>
      {selected && (
        <Button
          alignSelf="start"
          bg="transparent"
          color="brand.solid"
          mx="3"
          my="2"
          disabled={saving}
          onClick={() => setSelected(null)}
        >
          <AppIcon icon={ArrowLeft} size={16} />
          Back to people
        </Button>
      )}
      {phase === 'running' && (
        <FaceScanBanner
          queueState={queueState}
          progress={results?.progress ?? null}
          offset={offset}
          cancel={() => scan.current?.abort('cancelled')}
        />
      )}
      {error && (
        <Text role="alert" py="3" px="6" bg="danger.bg" color="danger.fg" overflowWrap="anywhere">
          {error}
        </Text>
      )}
      {recovery && !selected && !waiting && (
        <Flex gap="3" align="center" wrap="wrap" bg="bg.panel" px="6" py="4">
          <Stack gap="1" flex="1" minW="40">
            <Text fontWeight={600}>
              Scan interrupted · {recovery.checked.toLocaleString()} items checked
            </Text>
            <Text fontSize="sm" color="fg.muted">
              Restore earlier matches and continue scanning. Saved tags stay on the photos.
            </Text>
          </Stack>
          <Button onClick={() => void discard()}>Discard scan</Button>
          <Button
            className="primary"
            type="button"
            disabled={checking}
            onClick={() => void start(recovery.cursor, recovery)}
          >
            Resume scan
          </Button>
        </Flex>
      )}
      <Box flex="1" minH="0" overflowY="auto" key={selected ? 'review' : 'groups'}>
        {waiting ? (
          <Stack gap="4" minH="full" align="center" justify="center" p="6" textAlign="center">
            <Image src={portraits} alt="" w="12rem" />
            <Heading as="h2" fontSize="xl" role="status">
              {queueState === 'paused'
                ? 'Face scan paused'
                : phase === 'queued'
                  ? 'Face scan queued'
                  : 'Preparing face scan…'}
            </Heading>
            {phase === 'queued' && (
              <Text color="fg.muted" maxW="sm">
                {queueState === 'paused'
                  ? 'Resume the face scan in Activity.'
                  : 'Your face scan will start automatically when it reaches the front of the queue. You can leave this page.'}
              </Text>
            )}
            <Button type="button" onClick={() => scan.current?.abort('cancelled')}>
              Cancel scan
            </Button>
          </Stack>
        ) : selected ? (
          <Review
            group={selected}
            scanning={scanning}
            groups={visibleGroups}
            mergeIds={merging}
            onHide={() => setVisibility([selected], true)}
            saving={saving}
            setSaving={setSaving}
            onSaved={saved}
          />
        ) : !groups.length ? (
          <Flex minH="full" align="center" justify="center" px="5" py="6">
            <Stack align="center" textAlign="center" gap="6" width="full" maxW="md">
              <Image
                src={portraits}
                alt=""
                width="min(60%, 15rem)"
                css={{ '@media (max-height: 620px)': { width: '9rem' } }}
              />
              {scanning ? (
                <Stack gap="2">
                  <Heading as="h2" fontWeight={600} fontSize="xl">
                    Finding your first matches
                  </Heading>
                  <Text color="fg.muted">You can review faces as soon as they appear.</Text>
                </Stack>
              ) : (
                <>
                  <Stack gap="2" align="center">
                    <Heading as="h2" fontWeight={600} fontSize="2xl">
                      {(results && notice) ||
                        (results
                          ? results.progress.scanned
                            ? 'No faces found'
                            : 'No photos scanned'
                          : 'Find people in your photos')}
                    </Heading>
                    {results ? (
                      <ScanSummary results={results} />
                    ) : (
                      <Text color="fg.muted" maxW="sm">
                        Group similar faces and add names as photo tags. You can review matches as
                        they appear.
                      </Text>
                    )}
                  </Stack>
                  {results?.next && <NextBatch results={results} onContinue={start} />}
                  <Stack w="full" gap="4" textAlign="start">
                    <ScanScope roots={roots} value={scope} onChange={setScope} />
                    <Button
                      className="primary"
                      type="button"
                      minH="3rem"
                      disabled={
                        checking ||
                        !!recovery ||
                        (!!scope && !roots.some((root) => root.id === scope))
                      }
                      onClick={() => void start(null)}
                    >
                      <AppIcon icon={ScanFace} size={17} />
                      Scan photos
                    </Button>
                  </Stack>
                  <Stack gap="1" color="fg.muted" fontSize="xs" align="center">
                    <Flex gap="1.5" align="center">
                      <AppIcon icon={ShieldCheck} size={15} />
                      <Text>Face matching stays on this device.</Text>
                    </Flex>
                    <Text>Only confirmed names and positions you tag or hide are saved.</Text>
                  </Stack>
                </>
              )}
            </Stack>
          </Flex>
        ) : (
          results && (
            <GroupGallery
              results={results}
              groups={visibleGroups}
              hidden={hiddenGroups}
              onVisibility={setVisibility}
              scanning={scanning}
              notice={notice}
              lastIndex={lastIndex}
              filter={filter}
              onFilter={(value) => {
                setFilter(value);
                setLastIndex(0);
              }}
              onContinue={start}
              onSelect={(group, index, mergeIds) => {
                setMerging(mergeIds ?? []);
                setNotice('');
                setLastIndex(index);
                setSelected(group.id);
              }}
            />
          )
        )}
      </Box>
    </Flex>
  );
  return <Activity mode={active ? 'visible' : 'hidden'}>{page}</Activity>;
}

function GroupGallery({
  hidden,
  onVisibility,
  results,
  groups,
  scanning,
  notice,
  lastIndex,
  filter,
  onFilter,
  onContinue,
  onSelect,
}: {
  results: Results;
  groups: Group[];
  scanning: boolean;
  notice: string;
  lastIndex: number;
  filter: GroupFilter;
  onFilter: (value: GroupFilter) => void;
  onContinue: (cursor: string | null) => void;
  hidden: Group[];
  onVisibility: (groups: Group[], hide: boolean) => void;
  onSelect: (group: Group, index: number, mergeIds?: Group['id'][]) => void;
}) {
  const [checked, setChecked] = useState(new Set<Group['id']>());
  const chosen = groups.filter((g) => checked.has(g.id));
  const restoring = filter === 'Hidden';
  const named = groups.filter((group) => group.name);
  const visible = restoring
    ? hidden
    : filter === 'Named'
      ? named
      : filter === 'Unnamed'
        ? groups.filter((group) => !group.name)
        : groups;
  return (
    <Stack gap="5" p="6" css={{ '@container people (max-width: 600px)': { padding: '4' } }}>
      <Flex align="center" justify="space-between" wrap="wrap" gap="3">
        <Stack gap="1" minW="0">
          <Heading as="h2" fontSize="lg" fontWeight={600}>
            {visible.length} {visible.length === 1 ? 'person' : 'people'}
          </Heading>
          {!scanning && <ScanSummary results={results} />}
        </Stack>
        {(named.length > 0 || hidden.length > 0) && (
          <Flex
            role="group"
            aria-label="Filter people"
            gap="1"
            p="1"
            bg="bg.panel"
            borderRadius="control"
            wrap="wrap"
          >
            {filters
              .filter(
                (value) => value === 'All' || (value === 'Hidden' ? hidden.length : named.length),
              )
              .map((value) => {
                return (
                  <Button
                    key={value}
                    aria-pressed={filter === value}
                    onClick={() => {
                      setChecked(new Set());
                      onFilter(value);
                    }}
                    bg={filter === value ? 'brand.selected' : 'transparent'}
                    color={filter === value ? 'brand.solid' : 'fg.muted'}
                  >
                    {value}
                  </Button>
                );
              })}
          </Flex>
        )}
      </Flex>
      {!restoring && !!chosen.length && (
        <Flex
          role="group"
          aria-label="Selected people"
          bg="brand.selected"
          borderRadius="control"
          p="3"
          gap="2"
          wrap="wrap"
          align="center"
        >
          <Text fontWeight="semibold" me="auto">
            {chosen.length} selected
          </Text>
          <Button onClick={() => setChecked(new Set())}>Clear selection</Button>
          <Button
            onClick={() => {
              onVisibility(chosen, true);
              setChecked(new Set());
            }}
          >
            {chosen.length === 1 ? 'Hide person' : 'Hide people'}
          </Button>
          <Button
            className="primary"
            disabled={chosen.length < 2}
            onClick={() =>
              onSelect(
                chosen[0]!,
                visible.indexOf(chosen[0]!),
                chosen.map((g) => g.id),
              )
            }
          >
            Merge people
          </Button>
        </Flex>
      )}
      {results.next && <NextBatch results={results} onContinue={onContinue} />}
      {notice && !chosen.length && (
        <Flex
          role="status"
          align="center"
          gap="2"
          color="mint.fg"
          bg="mint.subtle"
          px="4"
          py="3"
          borderRadius="control"
          fontSize="sm"
          overflowWrap="anywhere"
        >
          <AppIcon icon={CircleCheck} size={16} />
          <Text>{notice}</Text>
        </Flex>
      )}
      {visible.length ? (
        <GroupPicker
          key={filter}
          items={visible}
          initialIndex={lastIndex}
          restoring={restoring}
          onSelect={restoring ? (group) => onVisibility([group], false) : onSelect}
          {...(!restoring && {
            checked,
            onCheck: (group: Group) => {
              const next = new Set(checked);
              if (next.has(group.id)) next.delete(group.id);
              else next.add(group.id);
              setChecked(next);
            },
          })}
        />
      ) : (
        <Text color="fg.muted">
          {filter === 'Unnamed'
            ? 'Everyone has a name.'
            : 'No people to show. Choose Hidden to bring people back.'}
        </Text>
      )}
    </Stack>
  );
}

function ScanSummary({ results: { progress } }: { results: Results }) {
  return (
    <Text fontSize="sm" color="fg.muted" overflowWrap="anywhere">
      {photoCount(progress.scanned)} scanned · {progress.skipped} skipped
      {progress.issue && ' · ' + progress.issue}
      {progress.omitted > 0 && ` · ${progress.omitted} faces omitted`}
    </Text>
  );
}

function NextBatch({
  results,
  onContinue,
}: {
  results: Results;
  onContinue: (cursor: string | null) => void;
}) {
  return (
    <Flex gap="3" align="center" wrap="wrap" bg="bg.panel" borderRadius="control" p="3">
      <Text flex="1" minW="16" fontSize="sm">
        The next batch replaces these results and keeps saved tags.
      </Text>
      <Button type="button" bg="bg.canvas" onClick={() => onContinue(results.next)}>
        Scan next batch
      </Button>
    </Flex>
  );
}

function FaceScanBanner({
  queueState,
  progress,
  offset,
  cancel,
}: {
  queueState: ActivityState | undefined;
  progress: Progress | null;
  offset: number;
  cancel: () => void;
}) {
  const descriptionId = useId();
  const { value, description } = faceScanProgress(progress, offset);
  return (
    <ScanBanner
      label="Face scan"
      summary={
        queueState === 'paused'
          ? 'Face scan paused'
          : queueState === 'queued'
            ? 'Face scan queued'
            : queueState === 'pause_requested'
              ? 'Pausing face scan…'
              : 'Looking for faces…'
      }
      progress={
        <Box className="job-progress">
          <ScanProgressTrack
            moving={value === undefined && (!queueState || queueState === 'running')}
            label="Face scan progress"
            value={value}
            descriptionId={descriptionId}
            description={description}
          />
        </Box>
      }
      actions={<Button onClick={cancel}>Cancel scan</Button>}
    >
      <Text id={descriptionId} className="preparation-detail">
        {description}
      </Text>
    </ScanBanner>
  );
}
