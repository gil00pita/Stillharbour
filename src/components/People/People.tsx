import { Box, Flex, Heading, Text, Field, NativeSelect, Stack } from '@chakra-ui/react';
import { ArrowLeft, ScanFace } from 'lucide-react';
import { ScanBanner } from '@/components/PreparationBanner';
import { ScanProgressTrack } from '@/components/ScanJobProgress';
import { useId, useEffect, useRef, useState } from 'react';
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
import { Review, GroupPicker } from './components/Review';

export function People({
  roots,
  onRefresh,
}: {
  roots: LibraryRoot[];
  onRefresh: () => Promise<void>;
}) {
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
    const controller = new AbortController();
    scan.current = controller;
    setError('');
    setNotice('');
    setScanning(true);
    setOffset(cursor ? offset + (results?.progress.checked ?? 0) : 0);
    setLastIndex(0);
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
    setNotice(
      edit.name
        ? `Tagged ${photoCount(edit.faces.length)} with “${edit.name}”. Find them in Albums / Tags.`
        : `Removed “${edit.previous}” from ${photoCount(edit.faces.length)}.`,
    );
    void onRefresh().catch((cause) =>
      setError('Tags saved. Could not refresh the library. ' + errorMessage(cause)),
    );
  }

  return (
    <>
      <PageHeader>
        <Flex as="header" className="toolbar">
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
      <Box flex="1" minH="0" overflowY="auto" p="6" key={selected ? 'review' : 'groups'}>
        {error && (
          <Text role="alert" mb="4" color="danger.fg">
            {error}
          </Text>
        )}
        {selected ? (
          <Review
            group={selected}
            groups={groups}
            saving={saving}
            setSaving={setSaving}
            onSaved={saved}
          />
        ) : scanning && !groups.length ? null : !results ? (
          <Stack maxW="md" mx="auto" pt="10" gap="5" align="start">
            <AppIcon icon={ScanFace} size={42} />
            <Heading as="h2" fontSize="xl">
              Find people in your photos
            </Heading>
            <Text>
              Review similar faces together, then give each person a name. Stillharbour adds that
              name as a tag to the photos you confirm.
            </Text>
            <Field.Root>
              <Field.Label>Scan photos in</Field.Label>
              <NativeSelect.Root>
                <NativeSelect.Field value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="">All library folders</option>
                  {roots.map((root) => (
                    <option key={root.id} value={root.id}>
                      {root.label}
                      {root.availability === 'offline' ? ' · Offline' : ''}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
            <Button className="primary" onClick={() => void start(null)}>
              Scan photos
            </Button>
            <Text fontSize="sm" color="fg.muted">
              Runs on this device using photo previews. Videos are skipped. Leaving People clears
              face groups. Only tags you save stay in the catalog. Originals are unchanged.
            </Text>
          </Stack>
        ) : (
          <GroupGallery
            results={results}
            groups={groups}
            scanning={scanning}
            notice={notice}
            lastIndex={lastIndex}
            onContinue={start}
            onSelect={(group, index) => {
              setNotice('');
              setLastIndex(index);
              setSelected(group.id);
            }}
          />
        )}
      </Box>
    </>
  );
}

function GroupGallery({
  results,
  groups,
  scanning,
  notice,
  lastIndex,
  onContinue,
  onSelect,
}: {
  results: Results;
  groups: Group[];
  scanning: boolean;
  notice: string;
  lastIndex: number;
  onContinue: (cursor: string | null) => void;
  onSelect: (group: Group, index: number) => void;
}) {
  return (
    <Stack gap="4">
      <Heading as="h2" fontSize="lg">
        {groups.length
          ? `${groups.length} face ${groups.length === 1 ? 'group' : 'groups'}`
          : results.progress.scanned
            ? 'No faces found'
            : 'No photos scanned'}
      </Heading>
      {!scanning && (
        <Text color="fg.muted">
          {photoCount(results.progress.scanned)} scanned · {results.progress.skipped} skipped
          {results.progress.issue && ' · ' + results.progress.issue}
          {results.progress.omitted > 0 && ` · ${results.progress.omitted} faces omitted`}
        </Text>
      )}
      {results.next && (
        <Flex gap="3" align="center" wrap="wrap">
          <Text>
            Review this batch first. Continuing replaces these groups and keeps saved tags.
          </Text>
          <Button onClick={() => onContinue(results.next)}>Scan next batch</Button>
        </Flex>
      )}
      {notice && (
        <Text role="status" color="fg.success" overflowWrap="anywhere">
          {notice}
        </Text>
      )}
      {groups.length ? (
        <>
          <Text>Open a group to check matches, merge groups or edit a name.</Text>
          <GroupPicker groups={groups} initialIndex={lastIndex} onSelect={onSelect} />
        </>
      ) : (
        <Text>Try another folder or check that photo previews are available.</Text>
      )}
    </Stack>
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
