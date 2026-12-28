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
import { FilterCardList } from '@/components/FilterFields';
import { GroupPicker } from './components/Gallery';
import { Review } from './components/Review';

const filters = ['All', 'Unnamed', 'Named'] as const;
type GroupFilter = (typeof filters)[number];

export function People({
  active = true,
  roots,
  onRefresh,
}: {
  active?: boolean;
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
  const selected = groups.find((group) => group.id === selectedId);
  const [offset, setOffset] = useState(0);
  const [lastIndex, setLastIndex] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const scan = useRef<AbortController | null>(null);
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
  useEffect(() => () => scan.current?.abort(), []);
  useEffect(() => {
    if (!protectReview) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [protectReview]);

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
    setPhase('requesting');
    const startOffset = resume?.offset ?? (cursor ? offset + (results?.progress.checked ?? 0) : 0);
    let slot: string | undefined;
    let started = false;
    try {
      slot = await waitForScanSlot(controller.signal, () => setPhase('queued'));
      if (controller.signal.aborted) return;
      started = true;
      setPhase('running');
      setOffset(startOffset);
      if (resume) setScope(resume.rootId ?? '');
      setRecovery(null);
      setLastIndex(0);
      setFilter('All');
      setResults(null);
      setGroups([]);
      const data = await scanPeople(
        resume ? resume.rootId : scope || null,
        cursor,
        controller.signal,
        (current, faces) => {
          if (controller.signal.aborted) return;
          setResults({ progress: current, next: null });
          if (faces.length) setGroups((prior) => addFaces(prior, faces));
        },
        startOffset,
        resume,
      );
      if (!controller.signal.aborted) {
        setResults(data);
        await checkpointScan(null);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(errorMessage(cause));
        setChecking(isTauri());
      }
    } finally {
      if (started && controller.signal.reason === 'cancelled') {
        await checkpointScan(null).catch((cause) => setError(errorMessage(cause)));
      }
      if (slot) await releaseScanSlot(slot).catch((cause) => setError(errorMessage(cause)));
      if (scan.current === controller) {
        scan.current = null;
        setPhase('idle');
        if (started && controller.signal.aborted) setNotice('Scan cancelled.');
      }
    }
  }

  function saved(edit: PersonEdit) {
    setGroups((prior) => applyEdit(prior, edit));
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
          variant="ghost"
          mx="4"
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
          progress={results?.progress ?? 'loading'}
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
          <Stack gap="3" minH="full" align="center" justify="center" p="6" textAlign="center">
            <Heading as="h2" fontSize="xl" role="status">
              {phase === 'queued' ? 'Face scan queued' : 'Preparing face scan…'}
            </Heading>
            {phase === 'queued' && (
              <Text color="fg.muted" maxW="sm">
                Your face scan will start automatically when the file scan finishes. You can leave
                this page.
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
            groups={groups}
            saving={saving}
            setSaving={setSaving}
            onSaved={saved}
          />
        ) : !groups.length ? (
          <Flex minH="full" align="center" justify="center" px="5" py="6">
            <Stack align="center" textAlign="center" gap="5" width="full" maxW="lg" pb="6">
              <Image
                src={portraits}
                alt=""
                width="min(68%, 18rem)"
                css={{ '@media (max-height: 620px)': { width: '14rem' } }}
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
                        See similar faces together and add names as photo tags, even while the scan
                        runs.
                      </Text>
                    )}
                  </Stack>
                  {results?.next && <NextBatch results={results} onContinue={start} />}
                  <Stack w="full" maxW="sm" gap="4" textAlign="start">
                    <Box maxH="52" overflowY="auto" p="1">
                      <FilterCardList
                        label="Scan photos in"
                        value={scope}
                        onChange={setScope}
                        disabled={false}
                        choices={[
                          { value: '', label: 'All library folders' },
                          ...roots.map((root) => ({
                            value: root.id,
                            label:
                              root.label + (root.availability === 'offline' ? ' · Offline' : ''),
                            count: root.fileCount,
                          })),
                        ]}
                      />
                    </Box>
                    <Button
                      className="primary"
                      type="button"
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
                  <Flex gap="2" color="fg.muted" fontSize="xs" align="center" maxW="full">
                    <AppIcon icon={ShieldCheck} size={16} />
                    <Text>
                      Scans stay on this device. Only confirmed names and face positions are saved.
                    </Text>
                  </Flex>
                </>
              )}
            </Stack>
          </Flex>
        ) : (
          results && (
            <GroupGallery
              results={results}
              groups={groups}
              scanning={scanning}
              notice={notice}
              lastIndex={lastIndex}
              filter={filter}
              onFilter={(value) => {
                setFilter(value);
                setLastIndex(0);
              }}
              onContinue={start}
              onSelect={(group, index) => {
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
  onSelect: (group: Group, index: number) => void;
}) {
  const named = groups.filter((group) => group.name);
  const visible =
    filter === 'Named'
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
        {named.length > 0 && (
          <Flex role="group" aria-label="Filter people" gap="1">
            {filters.map((value) => {
              return (
                <Button
                  key={value}
                  aria-pressed={filter === value}
                  onClick={() => onFilter(value)}
                  bg={filter === value ? 'brand.selected' : 'transparent'}
                >
                  {value}
                </Button>
              );
            })}
          </Flex>
        )}
      </Flex>
      {results.next && <NextBatch results={results} onContinue={onContinue} />}
      {notice && (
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
        <GroupPicker key={filter} items={visible} initialIndex={lastIndex} onSelect={onSelect} />
      ) : (
        <Text color="fg.muted">Everyone has a name.</Text>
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
  progress,
  offset,
  cancel,
}: {
  progress: Progress | 'loading';
  offset: number;
  cancel: () => void;
}) {
  const descriptionId = useId();
  const loaded = progress !== 'loading';
  const checked = loaded ? offset + progress.checked : 0;
  const value =
    loaded && progress.total > 0
      ? Math.min(99, Math.floor((100 * checked) / progress.total))
      : undefined;
  const description = loaded
    ? `${checked.toLocaleString()} of ${progress.total.toLocaleString()} library items checked · ${photoCount(progress.scanned)} scanned · ${progress.skipped} skipped`
    : 'Loading the local face matcher…';
  return (
    <ScanBanner
      label="Face scan"
      summary="Looking for faces…"
      progress={
        <Box className="job-progress">
          <ScanProgressTrack
            moving={value === undefined}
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
