import { folderDisplayPath } from '@/utils/folder-display-path';
import { metadataIssues } from '@/library/metadata-issues';
import { NativeSelect } from '@/components/NativeSelect';
import { X } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { mapFilterLabel } from '@/utils/map-filter-label';
import { Field, Box, Heading, Text, chakra } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import type { AssetQuery, MetadataIssue, FolderEntry, LibraryStatus } from '../../bindings';
import type { Section } from '../../library/model';
import { LIBRARY_SORTS } from '@/components/SortControl';
import { FilterCardList } from './components/FilterCardList';
import { FilterDate } from './components/FilterDate';
import { FilterSwitch } from './components/FilterSwitch';
import { FilterTag } from './components/FilterTag';
import { MinimumRating } from './components/MinimumRating';
import { displayBytes } from '../../inspection/format';
export function QueryFields({
  disabled = false,
  fixedTag = false,
  query,
  filter,
  status,
}: {
  disabled?: boolean;
  fixedTag?: boolean;
  query: AssetQuery;
  filter: (patch: Partial<AssetQuery>) => void;
  status: LibraryStatus;
}) {
  return (
    <>
      <chakra.section className="panel-criteria" css={{ display: 'grid', gap: '16px' }}>
        <Box className="form-grid">
          <FilterDate
            label="From date"
            value={query.fromDate}
            onChange={(fromDate) => filter({ fromDate })}
          />
          <FilterDate
            label="Through date"
            value={query.throughDate}
            onChange={(throughDate) => filter({ throughDate })}
          />
          <Field.Root asChild unstyled>
            <label>
              <Field.Label asChild unstyled>
                <span>Extension</span>
              </Field.Label>
              <Input
                value={query.extension}
                placeholder="jpg"
                onChange={(event) => filter({ extension: event.target.value })}
              />
            </label>
          </Field.Root>
          <Field.Root>
            <Field.Label>Camera</Field.Label>
            <Input
              disabled={disabled}
              value={query.camera ?? ''}
              maxLength={128}
              placeholder="Make or model"
              onChange={(event) => filter({ camera: event.target.value || null })}
            />
          </Field.Root>
          <Field.Root>
            <Field.Label>Metadata issue</Field.Label>
            <NativeSelect
              name="metadataIssue"
              disabled={disabled}
              value={query.metadataIssue ?? ''}
              onChange={(event) =>
                filter({ metadataIssue: (event.target.value || null) as MetadataIssue | null })
              }
            >
              <option value="">All photos</option>
              {Object.entries(metadataIssues).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            <Field.HelperText>
              Missing means a checked field is empty. Unknown includes unreadable or partially
              scanned metadata. Tags refer to the catalog.
            </Field.HelperText>
          </Field.Root>
          <FilterTag
            value={query.tag}
            readOnly={fixedTag}
            disabled={disabled}
            onChange={(tag) => filter({ tag })}
          />
          <MinimumRating
            value={query.minRating ?? 0}
            disabled={disabled}
            onChange={(minRating) => filter({ minRating })}
          />
          <SegmentedControl
            label="Review flag"
            value={query.rejected == null ? 'any' : query.rejected ? 'rejected' : 'not_rejected'}
            disabled={disabled}
            choices={[
              { value: 'any', label: 'All photos' },
              { value: 'rejected', label: 'Rejected only' },
              { value: 'not_rejected', label: 'Not rejected' },
            ]}
            onChange={(value) =>
              filter({ rejected: value === 'any' ? null : value === 'rejected' })
            }
          />
        </Box>
        <Box display="grid" gap="1">
          <FilterSwitch
            label="Favorites only"
            checked={query.favoritesOnly}
            disabled={disabled}
            onChange={(favoritesOnly) => filter({ favoritesOnly })}
          />
          <FilterSwitch
            label="Include tag descendants"
            checked={query.tagDescendants ?? false}
            disabled={disabled || fixedTag}
            onChange={(tagDescendants) => filter({ tagDescendants })}
          />
          <FilterSwitch
            label="Include missing files"
            checked={query.includeMissing}
            disabled={disabled}
            onChange={(includeMissing) => filter({ includeMissing })}
          />
          <FilterSwitch
            label="Similar groups · unavailable"
            title="Visual-similarity analysis is not available yet. No groups are inferred from filenames or cached previews."
            checked={false}
            disabled
          />
        </Box>
      </chakra.section>
      <chakra.section>
        <Heading as="h3" unstyled>
          Library &amp; sorting
        </Heading>
        <Box className="panel-query-fields">
          <FilterCardList
            label="Library"
            choices={[
              { value: '', label: 'All libraries' },
              ...status.roots.map((root) => ({
                value: root.id,
                label: root.label,
                count: root.fileCount,
              })),
            ]}
            value={query.rootId ?? ''}
            disabled={disabled}
            onChange={(rootId) => filter({ rootId: rootId || null, folder: '' })}
          />
          <FilterCardList
            label="Sort"
            choices={LIBRARY_SORTS}
            value={query.sort}
            disabled={disabled}
            onChange={(sort) => filter({ sort })}
          />
        </Box>
      </chakra.section>
    </>
  );
}

export function LibraryFacets({
  section,
  query,
  folders,
  tags,
  onFilter,
}: {
  section: Section;
  query: AssetQuery;
  folders: FolderEntry[];
  tags: string[];
  onFilter: (patch: Partial<AssetQuery>) => void;
}) {
  return (
    <>
      {section === 'Folders' && (
        <Box
          className="folder-strip"
          css={{
            '& h2': { fontSize: '17px', letterSpacing: '0', width: '100%', marginBottom: '4px' },
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '16px 0',
            borderBottom: '1px solid {colors.border}',
            maxHeight: '160px',
            overflow: 'auto',
            '& p': { fontSize: '12px', color: '{colors.fg.muted}' },
            '& button': {
              maxWidth: '100%',
              overflowWrap: 'anywhere',
              whiteSpace: 'normal',
              height: 'auto',
            },
          }}
        >
          <Heading as="h2" unstyled>
            Folders
          </Heading>
          {!query.rootId ? (
            <Text>Select a library to browse its folders.</Text>
          ) : (
            <>
              <Button
                type="button"
                aria-pressed={!query.folder}
                onClick={() => onFilter({ folder: '' })}
              >
                All folders
              </Button>
              {folders.map((folder) => (
                <Button
                  type="button"
                  key={folder.path}
                  aria-pressed={query.folder === folder.path}
                  onClick={() => onFilter({ folder: folder.path })}
                >
                  <bdi>{folderDisplayPath(folder.path || 'Library folder')}</bdi>{' '}
                  <small>{folder.count}</small>
                </Button>
              ))}
            </>
          )}
        </Box>
      )}
      {section === 'Tags' && (
        <Box
          className="folder-strip"
          css={{
            '& h2': { fontSize: '17px', letterSpacing: '0', width: '100%', marginBottom: '4px' },
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '16px 0',
            borderBottom: '1px solid {colors.border}',
            maxHeight: '160px',
            overflow: 'auto',
            '& p': { fontSize: '12px', color: '{colors.fg.muted}' },
            '& button': {
              maxWidth: '100%',
              overflowWrap: 'anywhere',
              whiteSpace: 'normal',
              height: 'auto',
            },
          }}
        >
          <Heading as="h2" unstyled>
            Tags
          </Heading>
          {tags.length ? (
            tags.map((tag) => (
              <Button
                type="button"
                key={tag}
                aria-pressed={query.tag === tag}
                onClick={() => onFilter({ tag: query.tag === tag ? '' : tag })}
              >
                <bdi>{tag}</bdi>
              </Button>
            ))
          ) : (
            <Text>Add tags in Photo details to organize your library.</Text>
          )}
        </Box>
      )}
    </>
  );
}

export function ActiveFilters({
  query,
  scope,
  roots = [],
  filter,
}: {
  query: AssetQuery;
  scope?: AssetQuery | undefined;
  roots?: LibraryStatus['roots'];
  filter: (patch: Partial<AssetQuery>) => void;
}) {
  const mapScope = mapFilterLabel(query);
  const fields = [
    'name',
    'folder',
    'extension',
    'fromDate',
    'throughDate',
    'minBytes',
    'maxBytes',
  ] as const;
  const names = {
    name: 'Filename or date',
    folder: 'Folder',
    extension: 'Extension',
    fromDate: 'From',
    throughDate: 'Through',
    minBytes: 'Min size',
    maxBytes: 'Max size',
  };
  return (
    <Box
      className="active-filters"
      minW="0"
      maxH="22vh"
      overflowY="auto"
      overscrollBehavior="contain"
      p="1"
      css={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px',
        '&:empty': { display: 'none' },
        '& bdi': { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
        '& svg': { flexShrink: 0 },
        '& button': {
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 'xs',
          padding: '3px 7px',
          minHeight: '28px',
        },
      }}
      aria-label="Active filters"
    >
      {fields
        .filter((key) => query[key])
        .map((key) => (
          <Button
            type="button"
            key={key}
            aria-label={`Remove ${names[key]} filter`}
            onClick={() => filter({ [key]: '' })}
          >
            {names[key]}:{' '}
            <bdi>
              {key === 'minBytes' || key === 'maxBytes' ? displayBytes(query[key]) : query[key]}
            </bdi>{' '}
            <AppIcon icon={X} size={14} />
          </Button>
        ))}
      {query.metadataIssue && (
        <Button
          type="button"
          aria-label="Remove metadata issue filter"
          onClick={() => filter({ metadataIssue: null })}
        >
          {metadataIssues[query.metadataIssue]} <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.camera && (
        <Button
          type="button"
          aria-label="Remove camera filter"
          onClick={() => filter({ camera: null })}
        >
          Camera <bdi>{query.camera}</bdi> <AppIcon icon={X} size={14} />
        </Button>
      )}
      {mapScope && (
        <Button
          type="button"
          aria-label={`Remove ${mapScope} filter`}
          onClick={() => filter({ mapBounds: null, mapCell: null, location: null })}
        >
          {mapScope} <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.rootId && (
        <Button
          type="button"
          aria-label="Remove Library filter"
          onClick={() => filter({ rootId: null, folder: '' })}
        >
          <bdi>{roots.find((root) => root.id === query.rootId)?.label ?? 'Library'}</bdi>
          <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.tag && !scope?.tag && (
        <Button
          type="button"
          aria-label="Remove active tag filter"
          onClick={() => filter({ tag: '' })}
        >
          Tag <bdi>{query.tag}</bdi> <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.tagDescendants && !scope?.tag && (
        <Button type="button" onClick={() => filter({ tagDescendants: false })}>
          Tag descendants <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.includeMissing !== (scope?.includeMissing ?? false) && (
        <Button
          type="button"
          onClick={() => filter({ includeMissing: scope?.includeMissing ?? false })}
        >
          {query.includeMissing ? 'Include missing' : 'Exclude missing'}{' '}
          <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.favoritesOnly && (
        <Button type="button" onClick={() => filter({ favoritesOnly: false })}>
          Favorites <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.placeId && (
        <Button type="button" onClick={() => filter({ placeId: null })}>
          Place <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.albumId && !scope && (
        <Button type="button" onClick={() => filter({ albumId: null })}>
          Album <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.minRating !== null && query.minRating !== undefined && (
        <Button type="button" onClick={() => filter({ minRating: null })}>
          Rating ≥ {query.minRating} <AppIcon icon={X} size={14} />
        </Button>
      )}
      {query.rejected !== null && query.rejected !== undefined && (
        <Button type="button" onClick={() => filter({ rejected: null })}>
          {query.rejected ? 'Rejected' : 'Not rejected'} <AppIcon icon={X} size={14} />
        </Button>
      )}
    </Box>
  );
}
