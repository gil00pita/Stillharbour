import {
  Box,
  Flex,
  Heading,
  Text,
  Field,
  NativeSelect,
  Stack,
  chakra,
  Image,
  Spinner,
} from '@chakra-ui/react';
import { ArrowLeft, ScanFace, Tag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import { AppIcon } from '@/components/AppIcon';
import type { LibraryRoot } from '../../bindings';
import { errorMessage } from '../../ipc';
import { scanPeople, photoCount, type Progress, type Results, type Group, type Face } from './scan';
import { Review, PagedGallery } from './components/Review';

export function People({
  roots,
  onRefresh,
}: {
  roots: LibraryRoot[];
  onRefresh: () => Promise<void>;
}) {
  const [scope, setScope] = useState('');
  const [progress, setProgress] = useState<Progress | 'loading' | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [selected, setSelected] = useState<Group | null>(null);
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
    setProgress('loading');
    try {
      const data = await scanPeople(scope || null, cursor, controller.signal, setProgress);
      if (!controller.signal.aborted) {
        setLastIndex(0);
        setResults(data);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (scan.current === controller) {
        scan.current = null;
        setProgress(null);
      }
    }
  }

  function saved(group: Group, leftovers: Face[]) {
    if (!results || !selected) return;
    const groups = results.groups.map((item) => (item === selected ? group : item));
    if (leftovers.length) groups.push({ id: groups.length, faces: leftovers });
    setResults({ ...results, groups });
    setSelected(null);
    setNotice(
      `Tagged ${photoCount(group.faces.length)} with “${group.name}”. Find them in Albums / Tags.`,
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
          {progress ? (
            <Button onClick={() => scan.current?.abort()}>Cancel scan</Button>
          ) : selected ? (
            <Button disabled={saving} onClick={() => setSelected(null)}>
              <AppIcon icon={ArrowLeft} />
              All groups
            </Button>
          ) : (
            results && (
              <Button
                onClick={() => {
                  setResults(null);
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
      <Box flex="1" minH="0" overflowY="auto" p="6" key={selected ? 'review' : 'groups'}>
        {error && (
          <Text role="alert" mb="4" color="danger.fg">
            {error}
          </Text>
        )}
        {progress ? (
          <Stack role="status" gap="3" align="center" mt="16">
            <Spinner boxSize="control" />
            <Heading fontSize="lg">
              {progress === 'loading' ? 'Loading the local face matcher…' : 'Looking for faces…'}
            </Heading>
            {progress !== 'loading' && (
              <Text>
                {photoCount(progress.scanned)} scanned · {progress.skipped} skipped ·{' '}
                {progress.checked} of {progress.total} library items
              </Text>
            )}
          </Stack>
        ) : selected ? (
          <Review group={selected} saving={saving} setSaving={setSaving} onSaved={saved} />
        ) : !results ? (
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
            notice={notice}
            lastIndex={lastIndex}
            onContinue={start}
            onSelect={(group, index) => {
              setNotice('');
              setLastIndex(index);
              setSelected(group);
            }}
          />
        )}
      </Box>
    </>
  );
}

function GroupGallery({
  results,
  notice,
  lastIndex,
  onContinue,
  onSelect,
}: {
  results: Results;
  notice: string;
  lastIndex: number;
  onContinue: (cursor: string | null) => void;
  onSelect: (group: Group, index: number) => void;
}) {
  return (
    <Stack gap="4">
      <Heading as="h2" fontSize="lg">
        {results.groups.length
          ? `${results.groups.length} face ${results.groups.length === 1 ? 'group' : 'groups'}`
          : results.progress.scanned
            ? 'No faces found'
            : 'No photos scanned'}
      </Heading>
      <Text color="fg.muted">
        {photoCount(results.progress.scanned)} scanned · {results.progress.skipped} skipped
        {results.progress.issue && ' · ' + results.progress.issue}
        {results.progress.omitted > 0 && ` · ${results.progress.omitted} faces omitted`}
      </Text>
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
      {results.groups.length ? (
        <>
          <Text>
            Choose a group to check the matches. Use the same tag for separate groups of the same
            person.
          </Text>
          <PagedGallery
            items={results.groups}
            initialIndex={lastIndex}
            render={(group, i) => (
              <chakra.button
                key={group.id}
                type="button"
                p="3"
                borderRadius="lg"
                cursor="pointer"
                minW="0"
                _hover={{ bg: 'bg.subtle' }}
                focusVisibleRing="outside"
                onClick={() => onSelect(group, i)}
              >
                <Image
                  src={group.faces[0]!.portrait}
                  alt=""
                  mx="auto"
                  width="full"
                  maxW="32"
                  aspectRatio="1"
                  borderRadius="full"
                />
                <Text mt="3" fontWeight="medium" truncate title={group.name}>
                  {group.name ? (
                    <>
                      <AppIcon icon={Tag} size={14} /> <bdi>{group.name}</bdi>
                    </>
                  ) : (
                    `Group ${i + 1}`
                  )}
                </Text>
                <Text fontSize="sm" color="fg.muted">
                  {photoCount(group.faces.length)}
                </Text>
              </chakra.button>
            )}
          />
        </>
      ) : (
        <Text>Try another folder or check that photo previews are available.</Text>
      )}
    </Stack>
  );
}
