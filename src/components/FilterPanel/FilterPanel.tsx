import { Field, Heading, Text, chakra } from '@chakra-ui/react';
import { Input } from '@/components/Input';
import { useEffect, useRef, useState } from 'react';
import { FilterSidebar } from '@/components/FilterSidebar';
import { parseFilterDate } from '@/utils/parse-filter-date';
import type { AssetQuery, AppPreferences, LibraryStatus } from '../../bindings';
import type { Section } from '../../library/model';
import { defaultQuery } from '../../library/model';
import {
  FileSizeRange,
  QueryFields,
  LibraryFacets,
  ActiveFilters,
} from '@/components/FilterFields';
import type { LibraryController } from '@/hooks/use-library-controller';
export type GalleryDisplay = {
  size: AppPreferences['thumbnailSize'];
  fit: AppPreferences['gridFit'];
};
function rangeError(query: AssetQuery) {
  if ([query.fromDate, query.throughDate].some((date) => date && !parseFilterDate(date)))
    return 'Enter a valid date in YYYY-MM-DD format.';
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
  onChange,
  onClose,
}: {
  controller: LibraryController;
  status: LibraryStatus;
  section: Section;
  onChange: (query: AssetQuery) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(c.query);
  const scope = c.albumScope;
  const [version, resetFields] = useState(0);
  const pending = useRef<AssetQuery | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function flush() {
    clearTimeout(timer.current);
    const next = pending.current;
    pending.current = null;
    if (next && JSON.stringify(next) !== JSON.stringify(c.query)) onChange(next);
  }
  function update(next: AssetQuery, delay = false) {
    setDraft(next);
    // Keep partial or reversed dates editable without blocking unrelated filters.
    if (rangeError(next)) {
      const { fromDate, throughDate } = pending.current ?? c.query;
      next = { ...next, fromDate, throughDate };
      if (rangeError(next)) return;
    }
    pending.current = next;
    clearTimeout(timer.current);
    if (delay) timer.current = setTimeout(flush, 180);
    else flush();
  }
  function filter(patch: Partial<AssetQuery>) {
    update({ ...draft, ...patch });
  }
  function reset() {
    update({
      ...defaultQuery,
      ...scope,
      deferPendingPreviews: c.query.deferPendingPreviews ?? false,
    });
    resetFields((value) => value + 1);
  }
  return (
    <FilterSidebar
      id="library-filter-panel"
      onClose={() => {
        flush();
        onClose();
      }}
      validationMessage={rangeError(draft)}
      onReset={reset}
      activeFilters={
        <ActiveFilters query={c.query} scope={scope} roots={status.roots} filter={filter} />
      }
    >
      {scope && <Text fontSize="sm">Filters apply only within this album.</Text>}
      <FileSizeRange
        key={`size-${version}`}
        minBytes={draft.minBytes}
        maxBytes={draft.maxBytes}
        disabled={c.selection.busy}
        onChange={(bounds) => update({ ...draft, ...bounds }, true)}
        onChangeEnd={flush}
      />
      <QueryFields
        disabled={c.selection.busy}
        fixedTag={Boolean(scope?.tag)}
        key={version}
        query={draft}
        status={status}
        filter={(patch) =>
          update(
            { ...draft, ...patch },
            'extension' in patch || 'tag' in patch || 'camera' in patch,
          )
        }
      />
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
              onChange={(event) => update({ ...draft, folder: event.target.value }, true)}
            />
          </label>
        </Field.Root>
        {!scope?.tag && draft.rootId === c.query.rootId && (
          <LibraryFacets
            section={section}
            query={draft}
            folders={c.folders}
            tags={c.tags}
            onFilter={filter}
          />
        )}
      </chakra.section>
    </FilterSidebar>
  );
}
