import { Box, Field, Heading, HStack, Text, chakra } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import type {
  AssetSummary,
  CatalogCollection,
  CorrectionDetail,
  PhotoAlbumChange,
  PhotoCorrections,
} from '@/bindings';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { errorMessage } from '@/ipc';
import { metadataIssues } from '@/library/metadata-issues';
import { metadata } from '@/metadata/ipc';

function observed(raw: string | null) {
  let fields: Record<string, unknown> = {};
  try {
    fields = JSON.parse(raw ?? '[]')?.[0] ?? {};
  } catch {
    // A failed read is unknown. Do not seed a correction from it.
  }
  return (...names: string[]) =>
    names
      .flatMap((key) => {
        const value = fields[key];
        return (Array.isArray(value) ? value : [value]).filter(
          (part) => typeof part === 'number' || (typeof part === 'string' && part.trim()),
        );
      })
      .join(' · ');
}

function fields(values: PhotoCorrections) {
  return {
    capturedAt: values.capturedAt ?? '',
    latitude: values.latitude?.toString() ?? '',
    longitude: values.longitude?.toString() ?? '',
    camera: values.camera ?? '',
    creator: values.creator ?? '',
    copyright: values.copyright ?? '',
  };
}

export function MetadataEditor({
  asset,
  raw,
  corrections,
  onSaved,
}: {
  asset: AssetSummary;
  raw: string | null;
  corrections: CorrectionDetail;
  onSaved: () => Promise<void>;
}) {
  // Keep the version and tag snapshot that the user actually saw through background refreshes.
  const [base] = useState({ corrections, tags: asset.tags });
  const [draft, setDraft] = useState(() => fields(base.corrections.values));
  const [tags, setTags] = useState(base.tags.join(', '));
  const [person, setPerson] = useState('');
  const [albums, setAlbums] = useState<CatalogCollection[] | null>(null);
  const [albumId, setAlbumId] = useState('');
  const [newAlbum, setNewAlbum] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const read = observed(raw);
  const previous = fields(base.corrections.values);
  const changed = JSON.stringify(draft) !== JSON.stringify(previous);
  const issue = (key: keyof typeof metadataIssues) => base.corrections.issues.includes(key);
  const unknown = issue('unknown') ? 'Unknown' : 'Not recorded';
  const missing = base.corrections.issues
    .filter((key) => key !== 'unknown' && key !== 'invalid')
    .map((key) => metadataIssues[key].replace(/^Missing /, ''));
  const latitude = read('GPSLatitude');
  const longitude = read('GPSLongitude');
  const location =
    latitude || longitude ? [latitude || 'Unknown', longitude || 'Unknown'].join(', ') : null;

  const tagChange = tags !== base.tags.join(', ') || !!person.trim();
  const dirty = changed || tagChange || Boolean(albumId);
  const value = (key: keyof typeof draft) => ({
    name: key,
    value: draft[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setDraft({ ...draft, [key]: event.target.value }),
  });
  async function loadAlbums() {
    setBusy(true);
    setError('');
    try {
      const items = await metadata({ kind: 'collections' }, 'collections');
      setAlbums(items.filter((item) => item.kind === 'album' && !item.archived));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!!draft.latitude !== !!draft.longitude) {
      setError('Enter both coordinates or clear both to use the original location.');
      return;
    }
    const album = albums?.find((item) => item.id === albumId);
    const assignment: PhotoAlbumChange | null =
      albumId === 'new'
        ? { kind: 'create', name: newAlbum.trim() }
        : album
          ? {
              kind: 'membership',
              id: album.id,
              expected_version: album.version,
              remove: base.corrections.albumIds.includes(album.id),
            }
          : null;
    const stamp = draft.capturedAt;
    const names =
      tags === base.tags.join(', ')
        ? base.tags
        : tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean);
    setBusy(true);
    setError('');
    try {
      await metadata(
        {
          kind: 'save_corrections',
          asset_id: asset.id,
          expected_revision: asset.revision,
          expected_version: base.corrections.version,
          values: {
            capturedAt: stamp.length === 16 ? stamp + ':00' : stamp || null,
            latitude: draft.latitude ? Number(draft.latitude) : null,
            longitude: draft.longitude ? Number(draft.longitude) : null,
            camera: draft.camera.trim() || null,
            creator: draft.creator.trim() || null,
            copyright: draft.copyright.trim() || null,
          },
          tags: tagChange
            ? { expected: base.tags, tags: person.trim() ? [...names, person.trim()] : names }
            : null,
          album: assignment,
        },
        'corrections',
      );
      await onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <chakra.form
      onSubmit={save}
      aria-label="Edit photo metadata"
      css={{ '& label': { margin: 0 }, '& [data-part=helper-text]': { overflowWrap: 'anywhere' } }}
    >
      <Heading as="h3" unstyled>
        Photo metadata
      </Heading>
      <chakra.fieldset
        display="flex"
        flexDirection="column"
        disabled={busy}
        gap="3"
        mt="2"
        minW="0"
        border="0"
        p="0"
      >
        <Text textStyle="sm" color="fg.muted">
          Edits stay in the catalog. Original files and sidecars are read-only. Clear a correction
          to restore the recorded value.
        </Text>
        {base.corrections.issues.length > 0 && (
          <Box bg="bg.subtle" borderRadius="md" p="3">
            {missing.length > 0 && (
              <>
                <Text textStyle="sm" fontWeight="medium">
                  Missing from scanned fields or tags
                </Text>
                <Text textStyle="sm" color="fg.muted">
                  {missing.join(' · ')}
                </Text>
              </>
            )}
            {issue('unknown') && (
              <Text textStyle="xs" mt="1">
                Some fields could not be checked for this file. A blank value may still exist in the
                original.
              </Text>
            )}
            {issue('invalid') && (
              <Text textStyle="xs" mt="1">
                Invalid date or coordinates. Check the recorded values below.
              </Text>
            )}
          </Box>
        )}
        <Field.Root>
          <Field.Label>Capture date and time</Field.Label>
          <Input
            type="datetime-local"
            step="1"
            min="0001-01-01T00:00"
            max="9999-12-31T23:59:59"
            {...value('capturedAt')}
          />
          <Field.HelperText>
            {asset.rawDate ? 'Recorded · ' + asset.rawDate : unknown}. Use local time.
          </Field.HelperText>
        </Field.Root>
        <Box>
          <HStack gap="2">
            {(['latitude', 'longitude'] as const).map((key, index) => (
              <Field.Root key={key} minW="0">
                <Field.Label>{index ? 'Longitude' : 'Latitude'}</Field.Label>
                <Input
                  type="number"
                  step="any"
                  min={index ? -180 : -90}
                  max={index ? 180 : 90}
                  {...value(key)}
                />
              </Field.Root>
            ))}
          </HStack>
          <Text mt="1" textStyle="xs" color="fg.muted">
            {location ? 'Recorded · ' + location : 'Location · ' + unknown}
          </Text>
        </Box>
        {(
          [
            ['camera', 'Camera', read('Make', 'Model')],
            ['creator', 'Creator', read('Creator', 'Artist')],
            ['copyright', 'Copyright', read('Copyright', 'Rights')],
          ] as const
        ).map(([key, label, source]) => (
          <Field.Root key={key}>
            <Field.Label>{label}</Field.Label>
            <Input maxLength={512} {...value(key)} />
            <Field.HelperText>{source ? 'Recorded · ' + source : unknown}</Field.HelperText>
          </Field.Root>
        ))}
        {Object.values(previous).some(Boolean) && (
          <Button
            alignSelf="start"
            type="button"
            onClick={() =>
              setDraft(
                fields({
                  capturedAt: null,
                  latitude: null,
                  longitude: null,
                  camera: null,
                  creator: null,
                  copyright: null,
                }),
              )
            }
          >
            Restore recorded values
          </Button>
        )}
        <Field.Root>
          <Field.Label>Tags, separated by commas</Field.Label>
          <Input
            name="tags"
            type="text"
            value={tags}
            maxLength={8192}
            onChange={(event) => setTags(event.target.value)}
          />
          <Field.HelperText>
            Keywords and people share the same list of photo tags.
          </Field.HelperText>
        </Field.Root>
        <Field.Root>
          <Field.Label>Add a person</Field.Label>
          <Input
            value={person}
            maxLength={128}
            pattern="[^,]+"
            onChange={(event) => setPerson(event.target.value)}
          />
          <Field.HelperText>Enter one name. Use People to link a name to a face.</Field.HelperText>
        </Field.Root>
        {albums ? (
          <Field.Root>
            <Field.Label>Album assignment</Field.Label>
            <NativeSelect value={albumId} onChange={(event) => setAlbumId(event.target.value)}>
              <option value="">Keep current albums</option>
              {albums.map((item) => (
                <option key={item.id} value={item.id}>
                  {base.corrections.albumIds.includes(item.id) ? 'Remove from ' : 'Add to '}
                  {item.name}
                </option>
              ))}
              <option value="new">Create a new album…</option>
            </NativeSelect>
            <Field.HelperText>
              Current albums ·{' '}
              {albums
                .filter((item) => base.corrections.albumIds.includes(item.id))
                .map((item) => item.name)
                .join(', ') || 'None'}
            </Field.HelperText>
          </Field.Root>
        ) : (
          <Button type="button" onClick={() => void loadAlbums()}>
            Edit albums
          </Button>
        )}
        {albumId === 'new' && (
          <Field.Root required>
            <Field.Label>New album name</Field.Label>
            <Input
              required
              value={newAlbum}
              maxLength={128}
              onChange={(event) => setNewAlbum(event.target.value)}
            />
          </Field.Root>
        )}
        <Box position={dirty ? 'sticky' : 'static'} bottom="0" py="2" bg="bg.panel" zIndex="1">
          {error && (
            <Text role="alert" color="danger.fg" textStyle="sm">
              {error}
            </Text>
          )}
          <Button type="submit" className="primary" width="full" disabled={busy || !dirty}>
            Save metadata
          </Button>
        </Box>
      </chakra.fieldset>
    </chakra.form>
  );
}
