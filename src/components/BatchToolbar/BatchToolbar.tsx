import { Box, Text, chakra } from '@chakra-ui/react';
import { Album, CheckCheck, Columns2, FolderTree, Heart, Link, Save, Tags, X } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { useState, type FormEvent } from 'react';
import { TagInput } from '@/components/TagInput';

export function BatchToolbar({
  loading,
  total,
  count,
  busy: working,
  frozen,
  canCompare,
  onFreeze,
  onFavorite,
  onClear,
  onTags,
  onCompare,
  onOrganization,
  onAlbum,
  onShare,
}: {
  loading: boolean;
  total: number;
  count: number;
  busy: boolean;
  frozen: boolean;
  canCompare: boolean;
  onFreeze: () => Promise<boolean>;
  onFavorite: () => void;
  onClear: () => void;
  onTags: (tags: string[]) => Promise<boolean>;
  onCompare: () => void;
  onOrganization?: () => void;
  onAlbum?: () => void;
  onShare?: () => void;
}) {
  const [freezing, setFreezing] = useState(false);
  const [selectionFailed, setSelectionFailed] = useState(false);
  const busy = working || freezing;
  async function selectAll() {
    setSelectionFailed(false);
    setFreezing(true);
    try {
      setSelectionFailed(!(await onFreeze()));
    } finally {
      setFreezing(false);
    }
  }
  const [tagEditor, setTagEditor] = useState<'closed' | 'open' | 'hidden'>('closed');
  const editingTags = tagEditor === 'open';
  const [tags, setTags] = useState<string[]>([]);
  async function saveTags(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pending = new FormData(event.currentTarget).get('batchTags');
    const values = [
      ...new Set([
        ...tags,
        ...(typeof pending === 'string' && pending.trim() ? [pending.trim()] : []),
      ]),
    ];
    if (!values.length) return;
    if (await onTags(values)) {
      setTags([]);
      setTagEditor('closed');
    }
  }
  return (
    <Box
      className="selection-area has-selection"
      position="absolute"
      insetInline="6"
      bottom="6"
      zIndex="10"
      maxH="50%"
      overflowY="auto"
      p="3"
      bg="bg.toolbar"
      borderRadius="panel"
      border="1px solid {colors.border.control}"
    >
      <Box
        className="results-heading"
        css={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px 16px',
          fontSize: '12px',
          minHeight: '34px',
          flexWrap: 'wrap',
          '& p': { margin: '0' },
          '& > div': { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
        }}
        role="toolbar"
        aria-label="Selected photo actions"
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
          );
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          if (index < 0) return;
          event.preventDefault();
          buttons[
            (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
          ]?.focus();
        }}
      >
        <Text role="status" fontWeight="medium" fontSize="sm">
          {count.toLocaleString()} selected
          {count > 0 && frozen && (
            <Text as="span" color="fg.muted">
              {' '}
              · All matching results
            </Text>
          )}
          {loading && ' · Updating library…'}
        </Text>
        <Box>
          {!editingTags && !frozen && (
            <Button
              disabled={!total || busy || loading}
              onClick={() => void selectAll()}
              title={`Select all ${total.toLocaleString()} photos and videos matching the current filters`}
            >
              <AppIcon icon={CheckCheck} size={16} />
              {freezing ? 'Selecting…' : 'Select all'}
            </Button>
          )}
          {count > 0 && (
            <>
              <Button
                disabled={busy}
                aria-expanded={editingTags}
                onClick={() => setTagEditor(editingTags ? 'hidden' : 'open')}
              >
                <AppIcon icon={Tags} size={16} />
                {editingTags ? 'Hide tags' : 'Add tags'}
              </Button>
              {!editingTags && (
                <>
                  <Button disabled={busy} onClick={onFavorite}>
                    <AppIcon icon={Heart} size={16} />
                    Favorite
                  </Button>
                  <Button
                    disabled={busy || !canCompare}
                    title={
                      canCompare
                        ? 'Open a read-only visual comparison'
                        : 'Choose 2–4 individual photos to compare'
                    }
                    onClick={onCompare}
                  >
                    <AppIcon icon={Columns2} size={16} />
                    Compare
                  </Button>
                  <Button
                    disabled={busy || !onAlbum}
                    title="Choose a virtual album for this selection"
                    onClick={onAlbum}
                  >
                    <AppIcon icon={Album} size={16} />
                    Add to album
                  </Button>
                  {onShare && (
                    <Button type="button" disabled={busy || loading} onClick={onShare}>
                      <AppIcon icon={Link} size={16} />
                      Share link
                    </Button>
                  )}
                  <OrganizationAction
                    busy={busy}
                    frozen={frozen}
                    count={count}
                    onPreview={onOrganization}
                  />
                </>
              )}
              <Button
                disabled={busy}
                onClick={() => {
                  setTagEditor('closed');
                  setTags([]);
                  onClear();
                }}
              >
                <AppIcon icon={X} size={16} />
                Clear selection
              </Button>
            </>
          )}
        </Box>
      </Box>
      {selectionFailed && !frozen && (
        <Text role="alert" color="fg.error" fontSize="sm" mt="2">
          Couldn’t select all results. Review the current photos and try again.
        </Text>
      )}
      {count > 0 && tagEditor !== 'closed' && (
        <chakra.form
          hidden={!editingTags}
          className="batch-tag-form"
          css={{
            paddingTop: '8px',
            display: editingTags ? 'flex' : 'none',
            flexWrap: 'wrap',
            alignItems: 'end',
            gap: '8px',
            '& .tag-field': { flex: '1 1 220px', minWidth: 0 },
            '& .help': { flexBasis: '100%', margin: '0' },
          }}
          onSubmit={(event) => void saveTags(event)}
        >
          <TagInput
            name="batchTags"
            label="Tags for selected photos"
            placeholder="Add a tag"
            values={tags}
            disabled={busy}
            onChange={setTags}
          />
          <Button disabled={busy} type="submit">
            <AppIcon icon={Save} size={16} />
            Save tags to selection
          </Button>
          <Text
            className="help"
            css={{
              fontSize: '13px',
              color: '{colors.fg.muted}',
              lineHeight: '20px',
              margin: '8px 0',
            }}
          >
            Adds to existing catalog tags. Originals and sidecars stay unchanged.
          </Text>
        </chakra.form>
      )}
    </Box>
  );
}

function OrganizationAction({
  busy,
  frozen,
  count,
  onPreview,
}: {
  busy: boolean;
  frozen: boolean;
  count: number;
  onPreview: (() => void) | undefined;
}) {
  const unsupportedScope = frozen || count > 240;
  return (
    <Button
      disabled={busy || unsupportedScope || !onPreview}
      title={
        unsupportedScope
          ? 'Choose up to 240 individual photos for a template preview'
          : 'Preview proposed names without changing originals'
      }
      onClick={onPreview}
    >
      <AppIcon icon={FolderTree} size={16} />
      Preview organization
    </Button>
  );
}
