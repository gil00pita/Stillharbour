import {
  Box,
  Field,
  Flex,
  Heading,
  Image,
  Input,
  SimpleGrid,
  Stack,
  Text,
  chakra,
} from '@chakra-ui/react';
import { useState, type ReactNode } from 'react';
import { Check, Plus } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { useTagSuggestions } from '@/hooks/use-tag-suggestions';
import { errorMessage, libraryData } from '../../../ipc';
import { photoTransform } from '../../../library/photoRotation';
import { previewUrl } from '../../../library/previews';
import { photoCount, type Face, type Group } from '../scan';

export function PagedGallery<T>({
  items,
  render,
  initialIndex = 0,
}: {
  items: T[];
  initialIndex?: number;
  render: (item: T, index: number) => ReactNode;
}) {
  const [start, setStart] = useState(Math.floor(initialIndex / 36) * 36);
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

export function Review({
  group,
  saving,
  setSaving,
  onSaved,
}: {
  group: Group;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (saved: Group, leftovers: Face[]) => void;
}) {
  const [excluded, setExcluded] = useState(new Set<string>());
  const [name, setName] = useState('');
  const [photos, setPhotos] = useState(false);
  const [error, setError] = useState('');
  const suggestions = useTagSuggestions(name);
  const label = name.trim();
  const count = group.faces.length - excluded.size;
  const tooLong = new TextEncoder().encode(label).length > 128;
  const canSave = !saving && count > 0 && label && !tooLong;
  async function save() {
    if (!canSave) return;
    const faces = group.faces.filter((face) => !excluded.has(face.id));
    const others = group.faces.filter((face) => excluded.has(face.id));
    setError('');
    setSaving(true);
    try {
      await libraryData(
        { kind: 'tag_person', photos: faces.map((face) => [face.id, face.revision]), name: label },
        'updated',
      );
      onSaved({ id: group.id, faces, name: label }, others);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Stack gap="4">
      <Heading as="h2" size="lg" overflowWrap="anywhere">
        {group.name ?? 'Check these matches'}
      </Heading>
      {!group.name && (
        <>
          <Text>
            Remove anyone who doesn’t belong. Unselected faces stay in a separate group for review.
          </Text>
          <chakra.form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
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
              <Button className="primary" type="submit" disabled={!canSave} loading={saving}>
                Tag {photoCount(count)}
              </Button>
            </Flex>
            {suggestions.failed && (
              <Text color="fg.muted">Couldn’t load existing tags. You can still type a name.</Text>
            )}
            {suggestions.collection.items.length > 0 && (
              <Flex wrap="wrap" gap="2" align="center" mt="2">
                <Text textStyle="sm" color="fg.muted">
                  Existing tags
                </Text>
                {suggestions.collection.items.map((tag) => (
                  <Button
                    type="button"
                    key={tag.label}
                    size="xs"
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
              <Text role="alert" color="fg.error" mt="2">
                {error}
              </Text>
            )}
          </chakra.form>
        </>
      )}
      <Flex gap="3" align="center" wrap="wrap">
        <Text>{group.name ? photoCount(count) : `${count} of ${group.faces.length} selected`}</Text>
        {!group.name && (
          <Button
            size="sm"
            disabled={saving}
            onClick={() =>
              setExcluded(excluded.size ? new Set() : new Set(group.faces.map((f) => f.id)))
            }
          >
            {excluded.size ? 'Select all' : 'Clear selection'}
          </Button>
        )}
        <Button size="sm" onClick={() => setPhotos(!photos)}>
          {photos ? 'Show faces' : 'Show photos'}
        </Button>
      </Flex>
      <PagedGallery
        items={group.faces}
        render={(face) => {
          const selected = !excluded.has(face.id);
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
                {!group.name && (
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
                )}
              </Box>
              <Text textStyle="sm" mt="1" truncate title={face.name}>
                <bdi>{face.name}</bdi>
              </Text>
            </>
          );
          return group.name ? (
            <Box key={face.id} minW="0">
              {content}
            </Box>
          ) : (
            <chakra.button
              type="button"
              key={face.id}
              disabled={saving}
              aria-pressed={selected}
              aria-label={face.name}
              onClick={() => {
                const next = new Set(excluded);
                if (selected) next.add(face.id);
                else next.delete(face.id);
                setExcluded(next);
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
