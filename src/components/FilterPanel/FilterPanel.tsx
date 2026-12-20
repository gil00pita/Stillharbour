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
function rangeError(query: AssetQuery) {
  if (query.fromDate && query.throughDate && query.fromDate > query.throughDate)
    return 'Choose an end date on or after the start date.';
  const { minBytes, maxBytes } = query;
  for (const size of [minBytes, maxBytes]) {
    if (size && (!/^\d+$/.test(size) || size.length > 19 || BigInt(size) > 9223372036854775807n))
      return 'Enter whole byte counts from 0 to 9,223,372,036,854,775,807.';
  }
  if (minBytes && maxBytes && BigInt(minBytes) > BigInt(maxBytes))
    return 'Maximum bytes must be at least the minimum.';
  return null;
}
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
  const invalidRange = rangeError(draft);
  const scope = c.albumScope;
  const [version, resetFields] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  async function selectAll() {
    setSelecting(true);
    setSelectionError(null);
    const success = await c.freeze();
    setSelecting(false);
    if (success) onClose();
    else
      setSelectionError(
        'Selection could not be created. Review the current results and try again.',
      );
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(c.query);
  return (
    <FilterSidebar
      id="library-filter-panel"
      onClose={onClose}
      onApply={() => onApply(draft)}
      busy={selecting}
      applyDisabled={c.selection.busy || Boolean(invalidRange)}
      validationMessage={invalidRange}
      onReset={() => {
        setDraft({
          ...defaultQuery,
          ...scope,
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
        {dirty ? 'Before changes · ' : ''}
        {c.page?.total.toLocaleString() ?? '…'} matching photos &amp; videos
      </Text>
      {scope && <Text fontSize="sm">Filters apply only within this album.</Text>}
      <ActiveFilters
        query={scope ? { ...draft, albumId: null, tag: scope.tag ? '' : draft.tag } : draft}
        filter={(patch) => setDraft((value) => ({ ...value, ...patch }))}
      />
      <chakra.section>
        <Heading as="h3" unstyled>
          Library &amp; sorting
        </Heading>
        <QueryFields
          fixedTag={Boolean(scope?.tag)}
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
        {!scope?.tag && draft.rootId === c.query.rootId && (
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
        disabled={
          selecting ||
          dirty ||
          c.loading ||
          c.selection.busy ||
          c.selection.frozen ||
          !c.page?.total
        }
        onClick={() => void selectAll()}
      >
        {selecting
          ? 'Selecting results…'
          : c.selection.frozen
            ? 'All results selected'
            : 'Select all results'}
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
