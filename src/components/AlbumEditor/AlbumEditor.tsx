import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { Box, Field, SimpleGrid, useRecipe, Text, chakra } from '@chakra-ui/react';
import type { AssetQuery, CatalogCollection, LibraryStatus } from '../../bindings';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { InspectionDialog } from '@/components/InspectionDialog';
import { metadata } from '../../metadata/ipc';
import { errorMessage } from '../../ipc';
import { defaultQuery } from '../../library/model';
import { useAssetFeed } from '@/hooks/use-asset-feed';
import { AssetBrowser, type PhotoViewportHandle } from '@/components/AssetBrowser';
import { albumEditorRecipe } from './AlbumEditor.recipe';

export function AlbumEditor({
  status,
  album,
  initialIds = [],
  onClose,
  onSaved,
}: {
  status: LibraryStatus;
  album?: CatalogCollection | undefined;
  initialIds?: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const firstField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(initialIds));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const [limitReached, setLimitReached] = useState(false);
  const onError = useCallback((e: unknown) => setError(errorMessage(e)), []);
  const query = useMemo<AssetQuery>(
    () => ({ ...defaultQuery, name: search, includeMissing: true }),
    [search],
  );
  const viewport = useRef<PhotoViewportHandle>(null);
  const remember = useCallback(() => viewport.current?.remember(), []);
  const feed = useAssetFeed(query, null, status.revision, onError, remember);
  const styles = useRecipe({ recipe: albumEditorRecipe })();
  const canSave = selected.size <= 500 && (album ? selected.size > 0 : Boolean(name.trim()));
  function toggle(id: string) {
    if (saving.current) return;
    if (selected.size >= 500 && !selected.has(id)) {
      setLimitReached(true);
      return;
    }
    setLimitReached(false);
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < 500) next.add(id);
      return next;
    });
  }
  async function save() {
    if (saving.current || !canSave) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      if (album)
        await metadata(
          {
            kind: 'collection_members',
            id: album.id,
            expected_version: album.version,
            expected_count: selected.size,
            selection: { kind: 'ids', ids: [...selected] },
            remove: false,
          },
          'membership',
        );
      else
        await metadata(
          { kind: 'create_album', name: name.trim(), asset_ids: [...selected] },
          'collection',
        );
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <InspectionDialog
      busy={busy}
      initialFocus={firstField}
      footer={
        <>
          <Text as="span" role="status">
            {selected.size} {selected.size === 1 ? 'photo' : 'photos'} selected{' '}
            <small>· up to 500 per save</small>
          </Text>
          <Button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button className="primary" type="submit" form={formId} disabled={busy || !canSave}>
            {busy ? 'Saving…' : album ? 'Add photos' : 'Create album'}
          </Button>
        </>
      }
      title={album ? `Add photos to ${album.name}` : 'Create an album'}
      onClose={() => {
        if (!saving.current) onClose();
      }}
    >
      <Box css={styles}>
        <chakra.form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Text className="album-hint">
            {album
              ? 'Choose photos from your library to add to this album.'
              : 'Give it a name, then choose the photos that belong.'}{' '}
            Originals stay in place.
          </Text>
          <SimpleGrid minChildWidth="16rem" gap="4">
            {!album && (
              <Field.Root required invalid={Boolean(error)}>
                <Field.Label>Album name</Field.Label>
                <Input
                  ref={firstField}
                  required
                  maxLength={128}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={busy}
                  placeholder="e.g. A day in the wild"
                />
                <Field.HelperText>Choose a unique name, including tag albums.</Field.HelperText>
              </Field.Root>
            )}
            <Field.Root>
              <Field.Label>Search library photos</Field.Label>
              <Input
                type="search"
                ref={album ? firstField : undefined}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                    event.preventDefault();
                }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                disabled={busy}
              />
            </Field.Root>
          </SimpleGrid>
          {(limitReached || selected.size > 500) && (
            <Text role="alert" color="fg.error">
              Choose up to 500 photos. Deselect a photo before adding another.
            </Text>
          )}
          <Box className="album-picker" aria-label="Choose album photos">
            {feed.page?.assets.length ? (
              <AssetBrowser
                assets={feed.page.assets}
                startIndex={feed.page.startIndex ?? 0}
                mode="grid"
                display={{ size: 'compact', fit: 'cover' }}
                selected={selected}
                selectionActive
                selectionFrozen={busy}
                activeId={null}
                onSelect={toggle}
                onInspect={toggle}
                onError={onError}
                onVisibleDate={() => {}}
                pageKey={feed.key}
                viewportHandle={viewport}
                onNearStart={feed.hasBefore ? feed.previous : undefined}
                onNearEnd={feed.hasAfter ? feed.next : undefined}
                pagingPaused={busy || feed.busy || Boolean(feed.error)}
                grouping={null}
              />
            ) : feed.error ? (
              <Text role="status">Photos could not load. Your selection is unchanged.</Text>
            ) : (
              <Text role="status">
                {feed.loading ? 'Loading photos…' : 'No matching photos in your library.'}
              </Text>
            )}
          </Box>
          {error && (
            <Text role="alert" color="fg.error" overflowWrap="anywhere">
              {error}
            </Text>
          )}
          {feed.error && (
            <Button type="button" onClick={feed.retry}>
              Retry photos
            </Button>
          )}
        </chakra.form>
      </Box>
    </InspectionDialog>
  );
}
