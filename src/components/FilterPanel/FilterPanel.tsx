import { Field, Heading, Text, chakra } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useState } from 'react';
import { FilterSidebar } from '@/components/FilterSidebar';
import type { AssetQuery, AppPreferences, LibraryStatus } from '../../bindings';
import type { Section } from '../../library/model';
import { defaultQuery } from '../../library/model';
import {
  QueryFields,
  LibraryFacets,
  RootAvailability,
  ActiveFilters,
} from '@/components/FilterFields';
import type { LibraryController } from '@/hooks/use-library-controller';
export type GalleryDisplay = {
  size: AppPreferences['thumbnailSize'];
  fit: AppPreferences['gridFit'];
};
export function FilterPanel({
  controller: c,
  status,
  section,
  onApply,
  onClose,
  onSettings,
  onRelink,
}: {
  controller: LibraryController;
  status: LibraryStatus;
  section: Section;
  onApply: (query: AssetQuery) => void;
  onClose: () => void;
  onSettings: (id: string) => void;
  onRelink: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(c.query);
  const [version, resetFields] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  async function selectAll() {
    setSelecting(true);
    setSelectionError(null);
    const success = await c.freeze();
    setSelecting(false);
    if (success) onClose();
    else setSelectionError('Selection could not be created. Try again.');
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(c.query);
  return (
    <FilterSidebar
      id="library-filter-panel"
      onClose={onClose}
      onApply={() => onApply(draft)}
      busy={selecting}
      applyDisabled={c.selection.busy}
      onReset={() => {
        setDraft({
          ...defaultQuery,
          deferPendingPreviews: c.query.deferPendingPreviews ?? false,
        });
        resetFields((value) => value + 1);
      }}
    >
      <Text
        className="help"
        css={{
          fontSize: '13px',
          color: '{colors.fg.muted}',
          lineHeight: '20px',
          margin: '8px 0',
        }}
      >
        {c.page?.total.toLocaleString() ?? '…'} matching photos &amp; videos
      </Text>
      <ActiveFilters
        query={draft}
        filter={(patch) => setDraft((value) => ({ ...value, ...patch }))}
      />
      <chakra.section>
        <Heading as="h3" unstyled>
          Library &amp; sorting
        </Heading>
        <QueryFields
          key={version}
          query={draft}
          status={status}
          filter={(patch) => setDraft((value) => ({ ...value, ...patch }))}
        />
      </chakra.section>
      <chakra.section>
        <Heading as="h3" unstyled>
          Folders &amp; tags
        </Heading>
        <Field.Root asChild unstyled>
          <label>
            <Field.Label asChild unstyled>
              <span>Folder (relative)</span>
            </Field.Label>
            <Input
              maxLength={2048}
              value={draft.folder}
              onChange={(event) => setDraft((value) => ({ ...value, folder: event.target.value }))}
            />
          </label>
        </Field.Root>
        {draft.rootId === c.query.rootId && (
          <LibraryFacets
            section={section}
            query={draft}
            folders={c.folders}
            tags={c.tags}
            onFilter={(patch) => setDraft((value) => ({ ...value, ...patch }))}
          />
        )}
      </chakra.section>
      <chakra.section>
        <Heading as="h3" unstyled>
          Library availability
        </Heading>
        <RootAvailability
          status={status}
          rootId={draft.rootId}
          onSettings={onSettings}
          onRelink={onRelink}
        />
      </chakra.section>
      <Button
        type="button"
        disabled={selecting || dirty || c.loading || c.selection.busy || !c.page?.total}
        onClick={() => void selectAll()}
      >
        Select all results
      </Button>
      {selectionError && <Text role="alert">{selectionError}</Text>}
      {dirty && (
        <Text
          className="help"
          css={{
            fontSize: '13px',
            color: '{colors.fg.muted}',
            lineHeight: '20px',
            margin: '8px 0',
          }}
        >
          Apply changes before selecting all matching results.
        </Text>
      )}
    </FilterSidebar>
  );
}
