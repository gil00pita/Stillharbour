import { Box, Heading, Text } from '@chakra-ui/react';
import { mapFilterLabel } from '@/utils/map-filter-label';
import { PhotoAlbumActions } from '@/components/PhotoAlbumActions';
import { Button } from '@/components/Button';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { AssetSummary, AssetQuery, LibraryStatus } from '../../bindings';
import { FilterPanel, type GalleryDisplay } from '@/components/FilterPanel';
import { DisplayPanel } from '@/components/DisplayPanel';
import type { PhotoViewportHandle } from '@/components/AssetBrowser';
import { PhotoCollection } from '@/components/PhotoCollection';
import { useLibraryController } from '@/hooks/use-library-controller';
import { LibraryHeader } from '@/components/LibraryHeader';
import { PhotoViewer } from '@/components/PhotoViewer';
import { ComparisonViewer } from '@/components/ComparisonViewer';
import { OrganizationPreview } from '@/components/OrganizationPreview';
import { BatchToolbar } from '@/components/BatchToolbar';
import { TextListControls } from '@/components/TextList';
import { PreparationBanner } from '@/components/PreparationBanner';
import { DEFAULT_TEXT_COLUMNS } from '../../library/textColumns';
import { photoOrigin, type PhotoOrigin } from '../../library/viewerMotion';
import { restoreAssetFocus } from '../../library/focus';
import { CatalogOrganizer } from '@/components/CatalogOrganizer';
import { type ViewMode, type Section } from '../../library/model';

export type { Section } from '../../library/model';
export function LibraryScreen({
  albumControls,
  initialQuery,
  initialSelectedId,
  onReturnToMap,
  catalogId = null,
  jobsControl,
  navigationControl,
  defaults,
  status,
  section,
  onError,
  onRefresh,
  onShowIssues,
  onSettings,
  onRelink,
}: {
  albumControls?: ReactNode;
  initialQuery?: AssetQuery | undefined;
  initialSelectedId?: string | null | undefined;
  onReturnToMap?: (() => void) | undefined;
  catalogId?: string | null;
  jobsControl?: ReactNode;
  navigationControl?: ReactNode;
  defaults: import('../../bindings').AppPreferences;
  status: LibraryStatus;
  section: Section;
  onError: (error: unknown) => void;
  onRefresh: () => Promise<void>;
  onShowIssues: (jobId: string) => void;
  onSettings: (id: string) => void;
  onRelink: (id: string) => Promise<void>;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const viewportHandle = useRef<PhotoViewportHandle>(null);
  const rememberWindow = useCallback(
    (followTop = false) => viewportHandle.current?.remember(followTop),
    [],
  );
  const c = useLibraryController({
    initialQuery,
    albumScope: albumControls ? initialQuery : undefined,
    initialSelectedId: initialSelectedId ?? null,
    status,
    section,
    onError,
    onRefresh,
    defaults,
    onWindowChange: rememberWindow,
  });
  const { query, page, loading, queryError, notice } = c;
  const { ids: selected, frozen, busy: batchBusy, count: selectionCount } = c.selection;
  const [columns, setColumns] = useState([...DEFAULT_TEXT_COLUMNS]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [displayOverride, setDisplay] = useState<Partial<GalleryDisplay>>({});
  const display: GalleryDisplay = {
    size: displayOverride.size ?? defaults.thumbnailSize,
    fit: displayOverride.fit ?? defaults.gridFit,
  };
  const returnPosition = useRef(0);
  const [origin, setOrigin] = useState<PhotoOrigin | undefined>(undefined);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [modeOverride, setMode] = useState<ViewMode | null>(null);
  const mode = modeOverride ?? defaults.galleryView;
  const [viewerInitial, setViewerInitial] = useState<AssetSummary | null>(null);
  const [comparison, setComparison] = useState<AssetSummary[] | null>(null);
  const [organizationIds, setOrganizationIds] = useState<string[] | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const selecting = selectionMode || selectionCount > 0 || frozen;
  const [catalogOpen, setCatalogOpen] = useState(false);
  function filter(patch: Partial<AssetQuery>) {
    c.filter(patch);
    if (!batchBusy) setViewerInitial(null);
  }
  async function openComparison() {
    const assets = await c.compare();
    if (assets) setComparison(assets);
  }
  const mapScope = mapFilterLabel(query);
  const clearMapScope = () => filter({ mapBounds: null, mapCell: null, location: null });
  function openFilters() {
    setDisplayOpen(false);
    setFilterOpen(true);
  }
  const header = (
    <LibraryHeader
      jobsControl={jobsControl}
      navigationControl={navigationControl}
      section={section}
      displayOpen={displayOpen}
      onDisplay={() => {
        setFilterOpen(false);
        setDisplayOpen(true);
      }}
      searchRef={searchRef}
      value={query.name}
      onSearch={(name) => filter({ name })}
      placeId={query.placeId}
      mapScope={mapScope ? { label: mapScope, onClear: clearMapScope } : undefined}
      onPlace={(place) => filter({ placeId: place?.id ?? null, ...(place ? { name: '' } : {}) })}
      busy={batchBusy}
      selecting={selecting}
      onSelect={() => {
        if (selecting) {
          c.clear();
          setSelectionMode(false);
        } else setSelectionMode(true);
      }}
      onFilter={openFilters}
      filterOpen={filterOpen}
      activeCount={
        Object.entries(query).filter(
          ([key, value]) =>
            !['sort', 'deferPendingPreviews', 'mapBounds', 'mapCell', 'location'].includes(key) &&
            !(c.albumScope && (key === 'albumId' || (key === 'tag' && c.albumScope.tag))) &&
            (key === 'includeMissing' && c.albumScope
              ? value !== c.albumScope.includeMissing
              : Boolean(value) || (key === 'rejected' && value != null)),
        ).length + (mapScope ? 1 : 0)
      }
    />
  );
  return (
    <PhotoAlbumActions
      status={status}
      onChanged={onRefresh}
      selection={{
        active: selecting,
        disabled: frozen || batchBusy,
        onSelect: (asset) => {
          setSelectionMode(true);
          if (!selected.has(asset.id)) c.select(asset.id, false);
        },
      }}
    >
      <Box
        className={`library-page ${selecting ? 'photo-selection-mode' : ''}`}
        css={{
          display: 'flex',
          flexDirection: 'column',
          flex: '1',
          minWidth: '0',
          minHeight: '0',
          position: 'relative',
          overflow: 'hidden',
          isolation: 'isolate',
          '&.photo-selection-mode': {
            '& .asset-check': { opacity: '1' },
            '& .date-heading input': { opacity: '1' },
          },
        }}
      >
        <Box
          className="library-underlay"
          css={{
            display: 'flex',
            flexDirection: 'column',
            flex: '1',
            minWidth: '0',
            minHeight: '0',
          }}
          inert={Boolean(viewerInitial)}
          aria-hidden={Boolean(viewerInitial)}
        >
          {header}
          {albumControls}
          {!albumControls && query.albumId && (
            <Box
              className="catalog-collection-scope"
              css={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '12px',
                alignItems: 'center',
                padding: '10px 24px',
                borderBottom: '1px solid {colors.border}',
              }}
            >
              <Text as="span">Virtual album filter active</Text>
              <Button onClick={() => filter({ albumId: null })}>Clear album filter</Button>
            </Box>
          )}
          {mapScope && (
            <Box className="map-filters">
              <Text as="span">
                {query.location === 'unavailable'
                  ? 'Photos with no usable location'
                  : 'Photos from the selected map area'}
              </Text>
              {onReturnToMap && <Button onClick={onReturnToMap}>Return to map</Button>}
              <Button onClick={clearMapScope}>Clear location filter</Button>
            </Box>
          )}
          <Box
            className="library-content"
            css={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: '0',
              flex: '1',
              position: 'relative',
            }}
          >
            <PreparationBanner
              status={status}
              rootId={query.rootId}
              onRefresh={onRefresh}
              onShowIssues={onShowIssues}
            />
            <Box
              className="library-content-body"
              css={{
                padding: '24px 24px 0',
                display: 'flex',
                flexDirection: 'column',
                minHeight: '0',
                flex: '1',
                '@media (max-width: 760px)': { padding: '14px 16px 0' },
              }}
            >
              {selectionCount > 0 && (
                <BatchToolbar
                  loading={loading}
                  total={page?.total ?? 0}
                  count={selectionCount}
                  busy={batchBusy}
                  frozen={frozen}
                  canCompare={!frozen && selected.size >= 2 && selected.size <= 4}
                  onCompare={() => void openComparison()}
                  onOrganization={() => setOrganizationIds([...selected])}
                  onAlbum={() => setCatalogOpen(true)}
                  onTags={c.addTags}
                  onFreeze={() => void c.freeze()}
                  onFavorite={() =>
                    void c.annotate({ favorite: true, rating: null, tags: null }).catch(onError)
                  }
                  onClear={c.clear}
                />
              )}
              {mode === 'list' && (
                <TextListControls
                  columns={columns}
                  onColumns={setColumns}
                  sort={query.sort}
                  onSort={(sort) => filter({ sort })}
                  busy={loading || batchBusy}
                />
              )}
              {queryError ? (
                <QueryFailure loading={loading} onRetry={c.retry} />
              ) : (
                <PhotoCollection
                  onReviewFilters={openFilters}
                  onClearSearch={() => {
                    filter({ name: '' });
                    searchRef.current?.focus();
                  }}
                  onSettings={onSettings}
                  columns={columns}
                  display={display}
                  viewportHandle={viewportHandle}
                  controller={c}
                  status={status}
                  mode={mode}
                  viewerOpen={Boolean(
                    viewerInitial ||
                    comparison ||
                    filterOpen ||
                    displayOpen ||
                    organizationIds ||
                    catalogOpen,
                  )}
                  onOpen={(id, opener) => {
                    const asset = page?.assets.find((asset) => asset.id === id);
                    if (asset && !loading) {
                      returnPosition.current = opener.closest('.asset-viewport')?.scrollTop ?? 0;
                      returnFocus.current = opener;
                      setOrigin(photoOrigin(opener));
                      setViewerInitial(asset);
                    }
                  }}
                />
              )}
              <Text
                className="screen-reader-status"
                css={{
                  position: 'absolute',
                  width: '1px',
                  height: '1px',
                  overflow: 'hidden',
                  clipPath: 'inset(50%)',
                }}
                role="status"
              >
                {notice}
              </Text>
            </Box>
          </Box>
        </Box>
        {catalogOpen && (
          <CatalogOrganizer
            roots={status.roots}
            query={query}
            selection={c.selection.scope}
            selectionCount={selectionCount}
            onBrowse={c.replaceQuery}
            onChanged={onRefresh}
            onClose={() => setCatalogOpen(false)}
          />
        )}
        {filterOpen && (
          <FilterPanel
            controller={c}
            status={status}
            section={section}
            onClose={() => setFilterOpen(false)}
            onSettings={onSettings}
            onRelink={onRelink}
            onApply={(draft) => {
              viewportHandle.current?.remember();
              if (JSON.stringify(draft) !== JSON.stringify(query)) c.replaceQuery(draft);
            }}
          />
        )}
        {displayOpen && (
          <DisplayPanel
            mode={mode}
            display={display}
            busy={batchBusy}
            onClose={() => setDisplayOpen(false)}
            onApply={(nextMode, nextDisplay) => {
              viewportHandle.current?.remember();
              setMode(nextMode);
              setDisplay(nextDisplay);
            }}
          />
        )}
        {viewerInitial && (
          <PhotoViewer
            wheelAction={defaults.photoWheelAction}
            key={viewerInitial.id}
            initial={viewerInitial}
            origin={origin}
            pageAssets={page?.assets ?? []}
            query={query}
            status={status}
            onAnnotate={c.annotate}
            onRotated={onRefresh}
            onError={onError}
            onClose={() => {
              setViewerInitial(null);
              restoreAssetFocus(viewerInitial.id, returnFocus.current, returnPosition.current);
            }}
          />
        )}
        {comparison && (
          <ComparisonViewer
            assets={comparison}
            status={status}
            onError={onError}
            onClose={() => setComparison(null)}
          />
        )}
        {organizationIds && (
          <OrganizationPreview
            catalogId={catalogId}
            preferredImportRoot={status.importDestination ?? null}
            assetIds={organizationIds}
            revision={status.revision}
            roots={status.roots}
            onClose={() => setOrganizationIds(null)}
          />
        )}
      </Box>
    </PhotoAlbumActions>
  );
}

function QueryFailure({ loading, onRetry }: { loading: boolean; onRetry: () => void }) {
  return (
    <Box
      className="empty-results"
      css={{
        flex: '1',
        textAlign: 'center',
        alignContent: 'center',
        padding: '24px 20px',
        overflowY: 'auto',
        '& h2': { fontSize: '22px' },
        '& p': { fontSize: '13px', color: '{colors.fg.muted}', lineHeight: '1.6' },
      }}
    >
      <Heading as="h2" unstyled>
        Library couldn’t be loaded
      </Heading>
      <Button mt="5" disabled={loading} onClick={onRetry}>
        {loading ? 'Retrying library…' : 'Retry library'}
      </Button>
    </Box>
  );
}
