import {
  Box,
  Dialog,
  Field,
  Flex,
  Heading,
  Image,
  Input,
  Grid,
  Portal,
  Stack,
  Text,
  chakra,
} from '@chakra-ui/react';
import { useRef, useState } from 'react';
import { Check, Plus, Images, ScanFace, Merge, UserMinus } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { PagedGallery, GroupPicker } from './Gallery';
import { PeopleSelect } from './PeopleSelect';
import { useTagSuggestions } from '@/hooks/use-tag-suggestions';
import { errorMessage, libraryData } from '../../../ipc';
import type { ReviewedFace } from '../../../bindings';
import { photoTransform } from '../../../library/photoRotation';
import { previewUrl } from '../../../library/previews';
import { photoCount, type PersonEdit, type Face, type Group } from '../scan';

export function Review({
  group,
  groups,
  mergeIds,
  onHide,
  scanning,
  saving,
  setSaving,
  onSaved,
}: {
  group: Group;
  groups: Group[];
  mergeIds: Group['id'][];
  onHide: () => void;
  scanning: boolean;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (edit: PersonEdit) => void;
}) {
  const merging = mergeIds.length > 1;
  const initial = groups.filter((item) => mergeIds.includes(item.id));
  const [selection, setSelection] = useState(
    () => new Set(merging ? initial.flatMap((item) => item.faces) : group.name ? [] : group.faces),
  );
  const [additional, setAdditional] = useState(
    () => new Set(mergeIds.filter((id) => id !== group.id)),
  );
  const [choosing, setChoosing] = useState(false);
  const [existing, setExisting] = useState('');
  const [name, setName] = useState(() => initial.find((item) => item.name)?.name ?? '');
  const [photos, setPhotos] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<PersonEdit | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const suggestions = useTagSuggestions(name);
  const label = name.trim();
  const items = [
    ...group.faces,
    ...groups.filter((item) => additional.has(item.id)).flatMap((item) => item.faces),
  ];
  const faces = items.filter((face) => selection.has(face));
  const count = faces.length;
  const single = faces.length === 1 ? faces[0] : undefined;
  const editableTags =
    single && !group.name && !merging
      ? single.tags.filter((tag) => !single.linkedNames.includes(tag))
      : [];
  const previous = merging ? '' : group.name || existing;
  const tooLong = new TextEncoder().encode(label).length > 128;
  const canSave =
    !saving &&
    count > 0 &&
    label &&
    label !== previous &&
    !tooLong &&
    (!merging || faces.some((face) => face.savedName !== label));
  const candidates = groups.filter(
    (candidate) =>
      candidate !== group && !additional.has(candidate.id) && (!group.name || candidate.name),
  );
  const target = groups.find((candidate) => candidate.name === label);
  const selectedIds = new Set(faces.map((face) => face.id));
  const conflict =
    selectedIds.size !== count ||
    faces.some((face) => face.linkedNames.includes(label) && face.savedName !== label);
  function select(next: Set<Face>) {
    setSelection(next);
    setExisting('');
    setError('');
  }
  function review(replacement: string | null) {
    if (saving || !count || (replacement !== null ? !canSave || conflict : !previous)) return;
    setError('');
    setPending({ faces, name: replacement, merging, ...(previous && { previous }) });
  }
  async function confirm(edit: PersonEdit) {
    if (saving) return;
    const { name: replacement, previous } = edit;
    const refs: ReviewedFace[] = edit.faces.map(({ id, revision, rotation, region }) => ({
      id,
      revision,
      rotationVersion: rotation?.version ?? 0,
      region: [region.left, region.top, region.width, region.height],
    }));
    setPending(null);
    setSaving(true);
    try {
      if (edit.merging && replacement) {
        await libraryData(
          {
            kind: 'merge_people',
            photos: refs.map((photo, index) => ({
              photo,
              previous: edit.faces[index]!.savedName ?? null,
            })),
            name: replacement,
          },
          'updated',
        );
      } else if (previous) {
        await libraryData(
          { kind: 'edit_person', photos: refs, previous, name: replacement },
          'updated',
        );
      } else if (replacement) {
        await libraryData({ kind: 'tag_person', photos: refs, name: replacement }, 'updated');
      }
      onSaved(edit);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }
  if (choosing) {
    return (
      <Stack gap="5" p="6">
        <Flex gap="3" align="center" justify="space-between">
          <Heading as="h2" fontSize="lg" fontWeight={600}>
            Merge people
          </Heading>
          <Button onClick={() => setChoosing(false)}>Cancel merge</Button>
        </Flex>
        <Text color="fg.muted" maxW="2xl">
          {group.name
            ? 'Choose the name to use for the selected photos.'
            : 'Choose another person to review together, or pick a name to use its tag.'}{' '}
          You’ll check the selection before saving.
        </Text>
        <GroupPicker
          items={candidates}
          onSelect={(candidate) => {
            if (candidate.name) setName(candidate.name);
            else {
              setAdditional(new Set(additional).add(candidate.id));
              select(new Set([...selection, ...candidate.faces]));
            }
            setChoosing(false);
          }}
        />
      </Stack>
    );
  }
  return (
    <Grid
      templateAreas={'"matches inspector"'}
      templateColumns="minmax(0, 1fr) 21rem"
      h="full"
      minH="0"
      css={{
        '& .person-inspector': {
          bg: 'bg.sidebar',
          borderLeft: '1px solid {colors.border}',
          padding: '6',
          overflowY: 'auto',
        },
        '& .person-heading': {
          display: 'flex',
          gap: '3',
          alignItems: 'center',
          paddingBottom: '4',
          borderBottom: '1px solid {colors.border}',
        },
        '& .person-actions': { display: 'grid', gap: '3' },
        '& .person-matches': { padding: '6', overflowY: 'auto' },
        '@container people (max-width: 740px)': {
          height: 'auto',
          gridTemplateAreas: '"inspector" "matches"',
          gridTemplateColumns: 'minmax(0, 1fr)',
          '& .person-inspector': {
            borderLeft: 0,
            borderBottom: '1px solid {colors.border}',
            padding: '4',
            gap: '3',
            overflowY: 'visible',
          },
          '& .person-heading img': { width: 'control' },
          '& .person-actions': { display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '2' },
          '& .person-actions > [data-scope="field"]': { flex: '1 1 14rem' },
          '& .person-matches': { padding: '4', overflowY: 'visible' },
        },
      }}
    >
      <Stack
        className="person-inspector"
        as="aside"
        aria-label="Person details"
        gridArea="inspector"
        minW="0"
        gap="5"
      >
        <Box className="person-heading">
          <Image
            src={group.faces[0]!.portrait}
            alt=""
            w="16"
            objectFit="cover"
            flexShrink="0"
            aspectRatio="1"
            borderRadius="50%"
          />
          <Stack gap="1.5" minW="0">
            <Heading as="h2" fontSize="lg" fontWeight={600} overflowWrap="anywhere">
              {merging
                ? 'Merge ' + mergeIds.length + ' people'
                : (group.name ?? `Person ${Number(group.id) + 1}`)}
            </Heading>
            <Text fontSize="sm" color="fg.muted">
              {merging
                ? 'Review the faces and choose one name for the selection.'
                : group.name
                  ? 'Select photos to replace or remove this name.'
                  : 'Select the faces that belong together.'}
              {scanning && (merging || !group.name) && ' New matches arrive unselected.'}
            </Text>
          </Stack>
        </Box>
        {editableTags.length > 0 && (
          <PeopleSelect
            label="Existing tag on this photo"
            value={existing}
            onChange={setExisting}
            disabled={saving}
          >
            <option value="">Add a name</option>
            {editableTags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </PeopleSelect>
        )}
        <chakra.form
          onSubmit={(e) => {
            e.preventDefault();
            review(label);
          }}
        >
          <Box className="person-actions">
            <Field.Root disabled={saving} invalid={tooLong} minW="0" gap="1.5">
              <Field.Label>Person’s name</Field.Label>
              <Input
                autoComplete="off"
                value={name}
                onFocus={suggestions.load}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter a name or reuse a tag"
              />
              <Field.ErrorText>Use a name of at most 128 bytes.</Field.ErrorText>
            </Field.Root>
            <Button
              className="primary"
              gap="2"
              type="submit"
              disabled={!canSave || !!conflict}
              loading={saving}
            >
              {count
                ? `${previous ? 'Replace on' : target || merging ? 'Merge' : 'Tag'} ${photoCount(count)}`
                : previous
                  ? 'Replace name'
                  : 'Tag photos'}
            </Button>
            {!merging && candidates.length > 0 && (
              <Button type="button" disabled={saving} onClick={() => setChoosing(true)}>
                <AppIcon icon={Merge} size={16} />
                Merge people
              </Button>
            )}
          </Box>
          {conflict && (
            <Text role="alert" fontSize="sm" color="danger.fg" pt="2">
              Two faces in the same photo can’t share a person. Deselect one before merging.
            </Text>
          )}
          {suggestions.failed && (
            <Text color="fg.muted">Couldn’t load existing tags. You can still type a name.</Text>
          )}
          {suggestions.collection.items.length > 0 && (
            <Flex wrap="wrap" gap="2" align="center" mt="2">
              <Text fontSize="sm" color="fg.muted">
                Existing tags
              </Text>
              {suggestions.collection.items.map((tag) => (
                <Button
                  type="button"
                  key={tag.label}
                  maxW="full"
                  disabled={saving}
                  onClick={() => setName(tag.label)}
                >
                  <Text truncate>{tag.label}</Text>
                </Button>
              ))}
            </Flex>
          )}
          {error && (
            <Text role="alert" fontSize="sm" color="danger.fg" pt="2">
              {error}
            </Text>
          )}
        </chakra.form>
        {!merging && (
          <Button disabled={saving} onClick={onHide}>
            Hide person
          </Button>
        )}
        {previous && (
          <Button
            type="button"
            bg="transparent"
            color="danger.fg"
            _hover={{ bg: 'danger.bg' }}
            alignSelf="start"
            px="1"
            disabled={saving || !count}
            onClick={() => review(null)}
          >
            <AppIcon icon={UserMinus} size={16} />
            Remove person{count > 0 && ` from ${photoCount(count)}`}
          </Button>
        )}
        {pending && (
          <Dialog.Root
            open
            initialFocusEl={() => cancel.current}
            onOpenChange={({ open }) => {
              if (!open) setPending(null);
            }}
          >
            <Portal>
              <Dialog.Backdrop />
              <Dialog.Positioner>
                <Dialog.Content maxW="md" mx="4" overflowWrap="anywhere">
                  <Dialog.Header>
                    <Dialog.Title>Confirm photo tags</Dialog.Title>
                  </Dialog.Header>
                  <Dialog.Body>
                    <Dialog.Description color="fg">
                      {pending.merging
                        ? 'Merge as “' + pending.name + '” on'
                        : pending.previous
                          ? pending.name
                            ? `Replace “${pending.previous}” with “${pending.name}” on`
                            : `Remove “${pending.previous}” from`
                          : `Add “${pending.name}” to`}{' '}
                      {photoCount(pending.faces.length)}?
                    </Dialog.Description>
                    {pending.merging &&
                      [
                        ...new Set(
                          pending.faces
                            .map((f) => f.savedName)
                            .filter((label) => label && label !== pending.name),
                        ),
                      ].map((old) => (
                        <Text key={old}>
                          Replace “{old}” on{' '}
                          {photoCount(pending.faces.filter((f) => f.savedName === old).length)}.
                        </Text>
                      ))}
                    <Text mt="3" color="fg.muted" fontSize="sm">
                      {pending.name
                        ? 'Stillharbour saves the name as a photo tag and links it to each selected face in this catalog.'
                        : 'Stillharbour removes the tag and its saved face position from the selected photos.'}{' '}
                      Other tags, original files and sidecars stay unchanged.
                    </Text>
                  </Dialog.Body>
                  <Dialog.Footer>
                    <Button ref={cancel} type="button" onClick={() => setPending(null)}>
                      Cancel
                    </Button>
                    <Button type="button" className="primary" onClick={() => void confirm(pending)}>
                      Confirm
                    </Button>
                  </Dialog.Footer>
                </Dialog.Content>
              </Dialog.Positioner>
            </Portal>
          </Dialog.Root>
        )}
      </Stack>
      <Stack className="person-matches" gap="4" gridArea="matches" minW="0" minH="0">
        <Flex gap="2" align="center" wrap="wrap">
          <Text fontSize="sm" fontWeight={600} me="auto">
            {count} of {items.length} selected
          </Text>
          <Button
            bg="transparent"
            color="brand.solid"
            disabled={saving}
            onClick={() => select(new Set(count === items.length ? [] : items))}
          >
            {count === items.length ? 'Clear selection' : 'Select all'}
          </Button>
          <Button onClick={() => setPhotos(!photos)}>
            <AppIcon icon={photos ? ScanFace : Images} size={16} />
            {photos ? 'Show faces' : 'Show photos'}
          </Button>
        </Flex>
        <PagedGallery
          items={items}
          render={(face) => {
            const selected = selection.has(face);
            const content = (
              <>
                <Box
                  position="relative"
                  aspectRatio="1"
                  css={{ containerType: 'size' }}
                  overflow="hidden"
                  borderRadius="control"
                  border="2px solid"
                  borderColor={selected ? 'brand.solid' : 'transparent'}
                  bg="bg.subtle"
                >
                  {photos ? (
                    <>
                      <Image
                        alt={face.name}
                        src={previewUrl(face, 512)}
                        css={photoTransform(face.rotation?.turns ?? 0)}
                        objectFit="contain"
                      />
                      <Box
                        aria-hidden="true"
                        position="absolute"
                        pointerEvents="none"
                        border="2px solid"
                        borderColor="white"
                        outline="1px solid {colors.black}"
                        borderRadius="sm"
                        left={`${face.region.left * 100}%`}
                        top={`${face.region.top * 100}%`}
                        w={`${face.region.width * 100}%`}
                        h={`${face.region.height * 100}%`}
                      />
                    </>
                  ) : (
                    <Image
                      src={face.portrait}
                      alt=""
                      width="full"
                      aspectRatio="1"
                      objectFit="cover"
                      display="block"
                    />
                  )}

                  <Flex
                    position="absolute"
                    top="2"
                    right="2"
                    bg={selected ? 'brand.solid' : 'bg.panel'}
                    color={selected ? 'brand.contrast' : 'fg'}
                    borderRadius="50%"
                    border="2px solid"
                    borderColor="bg.canvas"
                    p="1"
                  >
                    <AppIcon icon={selected ? Check : Plus} size={14} />
                  </Flex>
                </Box>
                {/* Keep the distinguishing filename suffix visible. The bdi preserves the name's own direction. */}
                <Text
                  dir="rtl"
                  fontSize="xs"
                  pt="1.5"
                  color={selected ? 'fg' : 'fg.muted'}
                  truncate
                  title={face.name}
                >
                  <bdi>{face.name}</bdi>
                </Text>
              </>
            );
            return (
              <chakra.button
                type="button"
                key={face.match + ':' + face.id}
                disabled={saving}
                aria-pressed={selected}
                aria-label={face.name}
                onClick={() => {
                  const next = new Set(selection);
                  if (selected) next.delete(face);
                  else next.add(face);
                  select(next);
                }}
                css={{
                  '&&': {
                    minWidth: 0,
                    background: 'transparent',
                    padding: 0,
                    border: 0,
                    borderRadius: 'control',
                  },
                  '&&:hover:enabled': { background: 'bg.hover' },
                }}
              >
                {content}
              </chakra.button>
            );
          }}
        />
      </Stack>
    </Grid>
  );
}
