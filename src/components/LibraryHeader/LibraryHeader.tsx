import { Funnel, SlidersHorizontal, SquareCheck } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Box, Heading, HStack, IconButton, chakra } from '@chakra-ui/react';
import { FilterButton } from '@/components/FilterButton';
import { PageHeader } from '@/components/PageHeader';
import { PhotoImport } from '@/components/PhotoImport';
import type { ReactNode, RefObject } from 'react';
import type { Section } from '../../library/model';
import { PlaceSearch } from '@/components/PlaceSearch';
import type { DirectorySelection, PlaceSummary } from '../../bindings';
export function LibraryHeader({
  onImport,
  jobsControl,
  navigationControl,
  section,
  total,
  value,
  searchRef,
  onSearch,
  placeId,
  mapScope,
  onPlace,
  busy,
  onFilter,
  filterOpen,
  activeCount,
  selecting = false,
  onSelect,
  onDisplay,
  displayOpen = false,
}: {
  jobsControl?: ReactNode;
  onImport?: ((selection: DirectorySelection) => void) | undefined;
  navigationControl?: ReactNode;
  section: Section;
  total?: number | undefined;
  value: string;
  searchRef?: RefObject<HTMLInputElement | null>;
  onSearch: (value: string) => void;
  placeId?: string | null | undefined;
  mapScope?: { label: string; onClear: () => void } | undefined;
  onPlace: (place: PlaceSummary | null) => void;
  busy: boolean;
  onFilter: () => void;
  filterOpen: boolean;
  activeCount: number;
  selecting?: boolean;
  onSelect?: () => void;
  onDisplay?: () => void;
  displayOpen?: boolean;
}) {
  return (
    <PageHeader>
      <chakra.header
        className="toolbar photo-toolbar"
        css={{
          flexShrink: '0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          minHeight: '64px',
          padding: '12px 24px',
          borderBottom: '1px solid {colors.border}',
          background: '{colors.bg.toolbar}',
          '@media (max-width: 600px)': { minHeight: '64px', padding: '18px 24px' },
          '& h1': { flex: '0 0 auto' },
          '& > .toolbar-secondary': {
            background: 'transparent',
            borderColor: 'transparent',
            color: '{colors.fg.muted}',
            padding: '7px 12px',
          },
          '& .jobs-trigger': {
            background: 'transparent',
            borderColor: 'transparent',
            color: '{colors.fg.muted}',
          },
          '& > .toolbar-secondary:hover:enabled': {
            background: '{colors.bg.hover}',
            color: 'var(--stillharbour-colors-fg, {colors.fg})',
          },
          '& .jobs-trigger:hover:enabled': {
            background: '{colors.bg.hover}',
            color: 'var(--stillharbour-colors-fg, {colors.fg})',
          },
          '@media (max-width: 760px)': {
            '& .toolbar-action-label': { display: 'none' },
            '& > .toolbar-secondary': { width: 'var(--control-height)', padding: '0' },
          },
        }}
      >
        {navigationControl}
        <Heading as="h1" unstyled>
          {section === 'Tags' ? 'Albums / Tags' : section}
          {section === 'Photos' && total !== undefined && (
            <>
              {' '}
              <chakra.span
                color="fg.secondary"
                fontSize="sm"
                fontWeight="normal"
                letterSpacing="normal"
              >
                ({total.toLocaleString()})
              </chakra.span>
            </>
          )}
        </Heading>
        <HStack gap="2" flex="1" minWidth="0">
          <PlaceSearch
            inputRef={searchRef}
            value={value}
            onSearch={onSearch}
            selectedId={placeId}
            onChange={onPlace}
            disabled={busy}
            filterScope={mapScope}
          />
          <FilterButton
            icon={Funnel}
            panelId="library-filter-panel"
            disabled={busy}
            open={filterOpen}
            onClick={onFilter}
            activeCount={activeCount}
          />
        </HStack>
        <Box className="header-actions" css={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onDisplay && (
            <IconButton
              aria-label="Display options"
              title="Display options"
              aria-haspopup="dialog"
              aria-expanded={displayOpen}
              aria-controls="library-display-panel"
              disabled={busy}
              onClick={onDisplay}
              width="control"
              height="control"
            >
              <AppIcon icon={SlidersHorizontal} />
            </IconButton>
          )}
          {jobsControl}
          {onSelect && (
            <IconButton
              type="button"
              aria-label={selecting ? 'Done selecting' : 'Select'}
              title={selecting ? 'Done selecting' : 'Select'}
              aria-pressed={selecting}
              disabled={busy}
              onClick={onSelect}
              width="control"
              height="control"
            >
              <AppIcon icon={SquareCheck} />
            </IconButton>
          )}
          {section === 'Photos' && onImport && (
            <PhotoImport disabled={busy || selecting} onSelected={onImport} />
          )}
        </Box>
      </chakra.header>
    </PageHeader>
  );
}
