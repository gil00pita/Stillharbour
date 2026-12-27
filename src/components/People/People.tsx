import { Box, Flex, Heading, Text, Image, Stack } from '@chakra-ui/react';
import { ArrowLeft, CircleCheck, RotateCcw, ScanFace, ShieldCheck } from 'lucide-react';
import { ScanBanner } from '@/components/PreparationBanner';
import { ScanProgressTrack } from '@/components/ScanJobProgress';
import { Activity, useId, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import { AppIcon } from '@/components/AppIcon';
import type { LibraryRoot } from '../../bindings';
import { errorMessage } from '../../ipc';
import {
  scanPeople,
  photoCount,
  type Progress,
  type Results,
  type Group,
  addFaces,
  applyEdit,
  type PersonEdit,
} from './scan';
import portraits from './components/people-art.svg';
import { PeopleSelect } from './components/PeopleSelect';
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
  const [scanning, setScanning] = useState(false);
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
  useEffect(() => () => scan.current?.abort(), []);

  async function start(cursor: string | null) {
    if (scan.current) return;
    const controller = new AbortController();
    scan.current = controller;
    setError('');
    setNotice('');
    setScanning(true);
    setOffset(cursor ? offset + (results?.progress.checked ?? 0) : 0);
    setLastIndex(0);
    setFilter('All');
    setResults(null);
    setGroups([]);
    try {
      const data = await scanPeople(scope || null, cursor, controller.signal, (current, faces) => {
        if (controller.signal.aborted) return;
        setResults({ progress: current, next: null });
        if (faces.length) setGroups((prior) => addFaces(prior, faces));
      });
      if (!controller.signal.aborted) {
        setResults(data);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (scan.current === controller) {
        scan.current = null;
        setScanning(false);
        if (controller.signal.aborted) setNotice('Scan cancelled.');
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
          {selected ? (
            <Button disabled={saving} onClick={() => setSelected(null)}>
              <AppIcon icon={ArrowLeft} />
              All groups
            </Button>
          ) : (
            !scanning &&
            results && (
              <Button
                onClick={() => {
                  setResults(null);
                  setGroups([]);
                  setNotice('');
                  setError('');
                }}
              >
                <AppIcon icon={RotateCcw} size={16} />
                Clear results
              </Button>
            )
          )}
        </Flex>
      </PageHeader>
      {scanning && (
        <FaceScanBanner
          progress={results?.progress ?? 'loading'}
          offset={offset}
          cancel={() => scan.current?.abort()}
        />
      )}
      {error && (
        <Text role="alert" py="3" px="6" bg="danger.bg" color="danger.fg" overflowWrap="anywhere">
          {error}
        </Text>
      )}
      <Box flex="1" minH="0" overflowY="auto" key={selected ? 'review' : 'groups'}>
        {selected ? (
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
                  <Flex
                    w="full"
                    gap="3"
                    align="center"
                    justify="center"
                    css={{ '@container people (max-width: 420px)': { flexDirection: 'column' } }}
                  >
                    <PeopleSelect label="Scan photos in" value={scope} onChange={setScope}>
                      <option value="">All library folders</option>
                      {roots.map((root) => (
                        <option key={root.id} value={root.id}>
                          {root.label}
                          {root.availability === 'offline' ? ' · Offline' : ''}
                        </option>
                      ))}
                    </PeopleSelect>
                    <Button className="primary" onClick={() => void start(null)}>
                      <AppIcon icon={ScanFace} size={17} />
                      Scan photos
                    </Button>
                  </Flex>
                  <Flex gap="2" color="fg.muted" fontSize="xs" align="center" maxW="full">
                    <AppIcon icon={ShieldCheck} size={16} />
                    <Text>Scans stay on this device. Only saved tags are kept.</Text>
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
            {visible.length} {visible.length === 1 ? 'face group' : 'face groups'}
          </Heading>
          {!scanning && <ScanSummary results={results} />}
        </Stack>
        {named.length > 0 && (
          <Flex role="group" aria-label="Filter face groups" gap="1">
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
        <GroupPicker
          key={filter}
          groups={groups}
          items={visible}
          initialIndex={lastIndex}
          onSelect={onSelect}
        />
      ) : (
        <Text color="fg.muted">All groups have names.</Text>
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
        The next batch replaces these groups and keeps saved tags.
      </Text>
      <Button bg="bg.canvas" onClick={() => onContinue(results.next)}>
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
