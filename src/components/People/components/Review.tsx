import {
  Box,
  Field,
  Flex,
  Heading,
  Image,
  Input,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  chakra,
} from '@chakra-ui/react';
import { useState, type ReactNode } from 'react';
import { Check, Plus, Tag } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { useTagSuggestions } from '@/hooks/use-tag-suggestions';
import { errorMessage, libraryData } from '../../../ipc';
import { photoTransform } from '../../../library/photoRotation';
import { previewUrl } from '../../../library/previews';
import { photoCount, type PersonEdit, type Face, type Group } from '../scan';

function PagedGallery<T>({
  items,
  render,
  initialIndex = 0,
}: {
  items: T[];
  initialIndex?: number;
  render: (item: T, index: number) => ReactNode;
}) {
  const [pageStart, setStart] = useState(Math.floor(initialIndex / 36) * 36);
  const start = Math.min(pageStart, Math.floor(Math.max(0, items.length - 1) / 36) * 36);
  const end = Math.min(start + 36, items.length);
  return (
    <>
      {items.length > 36 && (
        <Flex align="center" gap="3">
          <Button disabled={!start} onClick={() => setStart(start - 36)}>
            Previous
          </Button>
          <Text>
            {start + 1}–{end} of {items.length}
          </Text>
          <Button disabled={end === items.length} onClick={() => setStart(end)}>
            Next
          </Button>
        </Flex>
      )}
      <SimpleGrid minChildWidth="36" gap="3">
        {items.slice(start, end).map((item, i) => render(item, i + start))}
      </SimpleGrid>
    </>
  );
}

export function GroupPicker({
  groups,
  items = groups,
  initialIndex = 0,
  onSelect,
}: {
  groups: Group[];
  items?: Group[];
  initialIndex?: number;
  onSelect: (group: Group, index: number) => void;
}) {
  return (
    <PagedGallery
      items={items}
      initialIndex={initialIndex}
      render={(group) => (
        <chakra.button
          key={typeof group.id + group.id}
          type="button"
          p="3"
          borderRadius="lg"
          cursor="pointer"
          minW="0"
          _hover={{ bg: 'bg.subtle' }}
          focusVisibleRing="outside"
          onClick={() => onSelect(group, groups.indexOf(group))}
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
              `Group ${groups.indexOf(group) + 1}`
            )}
          </Text>
          <Text fontSize="sm" color="fg.muted">
            {photoCount(group.faces.length)}
          </Text>
        </chakra.button>
      )}
    />
  );
}

export function Review({
  group,
  groups,
  saving,
  setSaving,
  onSaved,
}: {
  group: Group;
  groups: Group[];
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (edit: PersonEdit) => void;
}) {
  const [selection, setSelection] = useState(() => new Set(group.name ? [] : group.faces));
  const [additional, setAdditional] = useState(new Set<Group['id']>());
  const [choosing, setChoosing] = useState(false);
  const [existing, setExisting] = useState('');
  const [name, setName] = useState('');
  const [photos, setPhotos] = useState(false);
  const [error, setError] = useState('');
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
    single && !group.name
      ? single.tags.filter(
          (tag) =>
            !groups.some(
              (other) => other.name === tag && other.faces.some((face) => face.id === single.id),
            ),
        )
      : [];
  const previous = group.name || existing;
  const tooLong = new TextEncoder().encode(label).length > 128;
  const canSave = !saving && count > 0 && label && label !== previous && !tooLong;
  const candidates = groups.filter(
    (candidate) =>
      candidate !== group && !additional.has(candidate.id) && (!group.name || candidate.name),
  );
  const target = groups.find((candidate) => candidate.name === label);
  const selectedIds = new Set(faces.map((face) => face.id));
  const conflict =
    selectedIds.size !== count ||
    target?.faces.some((face) => selectedIds.has(face.id) && !selection.has(face));
  function select(next: Set<Face>) {
    setSelection(next);
    setExisting('');
    setError('');
  }
  async function save(replacement: string | null) {
    if (saving || !count || (replacement !== null ? !canSave || conflict : !previous)) return;
    const refs: [string, string][] = faces.map((face) => [face.id, face.revision]);
    setError('');
    setSaving(true);
    try {
      if (previous) {
        await libraryData(
          { kind: 'edit_person', photos: refs, previous, name: replacement },
          'updated',
        );
      } else if (replacement) {
        await libraryData({ kind: 'tag_person', photos: refs, name: replacement }, 'updated');
      }
      onSaved({ faces, name: replacement, ...(previous && { previous }) });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }
  if (choosing) {
    return (
      <Stack gap="4">
        <Flex gap="3" align="center">
          <Heading as="h2" fontSize="lg">
            Merge groups
          </Heading>
          <Button onClick={() => setChoosing(false)}>Cancel merge</Button>
        </Flex>
        <Text>
          Choose a named group to use its tag.
          {!group.name &&
            ' Choose an unnamed group to review its faces together with these matches.'}{' '}
          Check the selection before saving.
        </Text>
        <GroupPicker
          groups={groups}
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
    <Stack gap="4">
      <Flex gap="3" align="center" wrap="wrap">
        <Heading as="h2" fontSize="lg" overflowWrap="anywhere">
          {group.name ?? 'Check these matches'}
        </Heading>
        {candidates.length > 0 && (
          <Button disabled={saving} onClick={() => setChoosing(true)}>
            Merge groups
          </Button>
        )}
      </Flex>
      <Text>
        {group.name
          ? 'Select photos to replace or remove this person’s tag.'
          : 'Check the selected faces. New matches arrive unselected. Reuse a name to merge groups.'}
      </Text>
      {editableTags.length > 0 && (
        <Field.Root maxW="sm" disabled={saving}>
          <Field.Label>Existing tag on this photo</Field.Label>
          <NativeSelect.Root>
            <NativeSelect.Field
              value={existing}
              onChange={(event) => setExisting(event.target.value)}
            >
              <option value="">Add a name</option>
              {editableTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
      )}
      <chakra.form
        onSubmit={(e) => {
          e.preventDefault();
          void save(label);
        }}
      >
        <Flex gap="3" wrap="wrap" align="end">
          <Field.Root disabled={saving} invalid={tooLong} flex="1" minW="48" maxW="sm">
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
            type="submit"
            disabled={!canSave || !!conflict}
            loading={saving}
          >
            {previous ? 'Replace on' : target ? 'Merge' : 'Tag'} {photoCount(count)}
          </Button>
          {previous && (
            <Button type="button" disabled={saving || !count} onClick={() => void save(null)}>
              Remove person from {photoCount(count)}
            </Button>
          )}
        </Flex>
        {conflict && (
          <Text role="alert" color="danger.fg">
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
          <Text role="alert" color="danger.fg" mt="2">
            {error}
          </Text>
        )}
      </chakra.form>

      <Flex gap="3" align="center" wrap="wrap">
        <Text>
          {count} of {items.length} selected
        </Text>
        <Button
          disabled={saving}
          onClick={() => select(new Set(count === items.length ? [] : items))}
        >
          {count === items.length ? 'Clear selection' : 'Select all'}
        </Button>
        <Button onClick={() => setPhotos(!photos)}>{photos ? 'Show faces' : 'Show photos'}</Button>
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
                borderRadius="md"
                bg="bg.subtle"
              >
                {photos ? (
                  <Image
                    alt={face.name}
                    src={previewUrl(face, 512)}
                    css={photoTransform(face.rotation?.turns ?? 0)}
                    objectFit="contain"
                  />
                ) : (
                  <Image src={face.portrait} alt="" width="full" />
                )}

                <Flex
                  position="absolute"
                  top="2"
                  right="2"
                  bg={selected ? 'brand.solid' : 'bg.panel'}
                  color={selected ? 'brand.contrast' : 'fg'}
                  borderRadius="full"
                  p="1"
                >
                  <AppIcon icon={selected ? Check : Plus} />
                </Flex>
              </Box>
              <Text fontSize="sm" mt="1" truncate title={face.name}>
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
              minW="0"
              cursor="pointer"
              p="1"
              borderWidth="2px"
              borderRadius="lg"
              borderColor={selected ? 'brand.solid' : 'border'}
              focusVisibleRing="outside"
            >
              {content}
            </chakra.button>
          );
        }}
      />
    </Stack>
  );
}
