import { VideoSupportProvider } from '@/components/VideoSupport';
import { SetupTasks } from './components/SetupTasks';
import { useSetupQueue } from '@/hooks/use-setup-queue';
import { FirstRunWizard } from '@/components/FirstRunWizard';
import { SharedPage } from '@/components/SharedPage';
import { ShareDialog } from '@/components/ShareDialog';
import {
  PanelLeftOpen,
  PanelLeftClose,
  Image as ImageIcon,
  Folder,
  Tags,
  Share2,
  Map as MapIcon,
  SlidersHorizontal,
  Copy,
  UsersRound,
  ShieldCheck,
  HardDrive,
  HardDriveDownload,
  ArrowRightLeft,
  Smartphone,
  Settings,
  LayoutGrid,
  CircleAlert,
  ArrowLeft,
  type LucideIcon,
} from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { LibraryFolder } from '@/components/LibraryLocation';
import { PageHeader } from '@/components/PageHeader';
import { PhotoImport } from '@/components/PhotoImport';
import { metadata } from '../../metadata/ipc';
import { AlbumsPage } from '@/components/AlbumsPage';
import { AlbumEditor } from '@/components/AlbumEditor';
import type { AlbumSummary, CatalogCollection } from '../../bindings';
import { Button } from '@/components/Button';
import { useRef, useState, type ReactNode } from 'react';
import { useFoundation } from '@/hooks/use-foundation';
import { usePreferences } from '@/hooks/use-preferences';
import { SettingsScreen } from '@/components/SettingsScreen';
import type {
  AssetQuery,
  DirectorySelection,
  LibraryRoot,
  RootMode,
  ScanFilter,
} from '../../bindings';
import { MapScreen } from '@/components/MapScreen';
import { initialMapState, type MapBrowseState } from '../../map/state';
import { ActivityButton } from '@/components/ActivityButton';
import { ActivityDrawer } from '@/components/ActivityDrawer';
import { LibraryScreen, type Section } from '@/components/LibraryScreen';
import { FolderExplorer } from '@/components/FolderExplorer';
import { InspectionScreen, type InspectionSection } from '@/components/InspectionScreen';
import { RootSetup } from '@/components/RootSetup';
import logo from '../../../assets/branding/stillharbour-logo.svg';
import { libraryData } from '../../ipc';
import { BackupScreen } from '@/components/BackupScreen';
import { StructureFormatter } from '@/components/StructureFormatter';
import { FaceScanActivityProvider, People } from '@/components/People';
import { useCatalogSwitchState } from '../../backup/catalogSwitchState';
import { CatalogSwitchStopped } from '@/components/CatalogSwitchStopped';
import { NotesDraftContext, type NotesDraft } from '../../metadata/notesDrafts';
import { ErrorToast } from '@/components/ErrorToast';
import { Box, Text, Heading, Image, chakra, useMediaQuery } from '@chakra-ui/react';

type AppSection =
  | Section
  | 'Settings'
  | InspectionSection
  | 'Backup'
  | 'Folder Sync'
  | 'Devices'
  | 'Structure Formatter'
  | 'Map'
  | 'Shared'
  | 'People';
const utilities = [
  'People',
  'Duplicates',
  'Integrity',
  'Storage',
  'Backup',
  'Folder Sync',
  'Devices',
] as const satisfies readonly AppSection[];
type LibraryLaunch = { query: AssetQuery; selectedId: string | null; generation: number };
export default function App() {
  const stopped = useCatalogSwitchState();
  return stopped ? (
    <CatalogSwitchStopped state={stopped} />
  ) : (
    <FaceScanActivityProvider>
      <VideoSupportProvider>
        <ConnectedApplication />
      </VideoSupportProvider>
    </FaceScanActivityProvider>
  );
}

function ConnectedApplication() {
  const app = useFoundation();
  const queue = useSetupQueue(app);
  const {
    foundation,
    status,
    selected,
    setSelected,
    setSettingsId,
    busy,
    error,
    setError,
    notice,
    refresh,
    chooseFolder,
  } = app;
  const settings = usePreferences();
  const preferences = settings.preferences;
  const [structureLocked, setStructureLocked] = useState(false);
  const [page, setSection] = useState<AppSection | 'Hostname' | 'Backups' | null>(null);
  const startBackups = page === 'Backups' || (!page && app.openBackup);
  const section =
    page === 'Hostname'
      ? 'Settings'
      : page === 'Backups'
        ? 'Backup'
        : (page ?? (startBackups ? 'Backup' : 'Photos'));
  const [activity, setActivity] = useState<{ issueJobId: string | null } | null>(null);
  const activityButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  function openActivity(issueJobId: string | null = null) {
    opener.current =
      issueJobId && document.activeElement instanceof HTMLButtonElement
        ? document.activeElement
        : activityButton.current;
    setActivity({ issueJobId });
  }
  function closeActivity() {
    setActivity(null);
    const origin = opener.current;
    setTimeout(() => {
      const target = origin?.isConnected && !origin.disabled ? origin : activityButton.current;
      target?.focus({ preventScroll: true });
    }, 0);
  }

  const [mapState, setMapState] = useState(initialMapState);
  const [libraryLaunch, setLibraryLaunch] = useState<LibraryLaunch | null>(null);
  const [navigationOverride, setNavigationOverride] = useState<boolean | null>(null);
  const [compact, narrow] = useMediaQuery(['(max-width: 850px)', '(max-width: 600px)'], {
    ssr: false,
  });
  const collapsed = navigationOverride ?? (narrow || preferences?.navigationCollapsed || false);
  const sidebarWidth = collapsed ? '72px' : compact ? '184px' : '240px';
  const hasLibrary = Boolean(status?.roots.length);
  const jobsControl = null;
  if (app.created)
    return (
      <Box m="auto" p="8" maxW="lg" role="status">
        <Heading>Library created</Heading>
        <Text>
          Close and reopen Stillharbour to open the new library. Use Import to add photos from
          existing folders.
        </Text>
        {error && <Text role="alert">{error}</Text>}
      </Box>
    );
  const configuring =
    !foundation || !preferences || Boolean(selected) || (!hasLibrary && section !== 'Settings');
  return (
    <Box
      className={`app-shell ${hasLibrary ? 'has-library' : ''} ${collapsed ? 'navigation-collapsed' : ''}`}
      css={{
        // Focus changes in WKWebView must only scroll the active workspace.
        position: 'fixed',
        inset: '0',
        minHeight: '0',
        display: 'grid',
        '--sidebar-width': sidebarWidth,
        gridTemplateColumns: 'var(--sidebar-width) minmax(0, 1fr)',
        gridTemplateRows: 'minmax(0, 1fr)',
        '&.has-library main:not(.setup-page, .settings-main)': { overflow: 'hidden' },
        '&.navigation-collapsed': {
          '--collapsed-navigation-padding': '14px',
          '& .brand': { justifyContent: 'center', padding: '0' },
          '& .brand > span': { display: 'none' },
          '& .nav-label': { display: 'none' },
          '& .sidebar nav[aria-label] button': {
            width: 'calc(var(--sidebar-width) - 1px - 2 * var(--collapsed-navigation-padding))',
            justifyContent: 'center',
            padding: '10px',
          },
          '& .sidebar .sidebar-footer .jobs-count': { position: 'absolute', top: '0', right: '0' },
          '& .sidebar > nav': {
            // Leave the scrollbar gutter outside the centred button and its focus ring.
            paddingInlineStart: 'var(--collapsed-navigation-padding)',
            paddingInlineEnd: '0',
            overflowX: 'hidden',
          },
          '& .sidebar-footer': { paddingInline: 'var(--collapsed-navigation-padding)' },
          '& .nav-group-label': {
            fontSize: '0',
            height: '1px',
            background: '{colors.border}',
            margin: '12px',
          },
        },
      }}
    >
      <Sidebar
        locked={structureLocked || (busy && Boolean(foundation?.librarySetupRequired))}
        backupActive={status?.backupActive}
        folderSyncActive={status?.folderSyncActive}
        jobsControl={
          <ActivityButton
            setupCount={queue.count}
            status={status}
            current={Boolean(activity)}
            buttonRef={activityButton}
            onOpen={() => openActivity()}
          />
        }
        hasLibrary={hasLibrary}
        version={foundation?.version}
        section={section === 'Structure Formatter' ? 'Settings' : section}
        collapsed={collapsed}
        onToggleNavigation={() => setNavigationOverride(!collapsed)}
        onNavigate={(item) => {
          if (structureLocked || (busy && foundation?.librarySetupRequired)) return;
          setLibraryLaunch(null);
          setSection(item);
          setSelected(null);
          setSettingsId(null);
        }}
      />
      <chakra.main
        id="library"
        className={
          configuring ? 'setup-page' : section === 'Settings' ? 'settings-main' : undefined
        }
      >
        <ErrorToast
          workspaceInset={sidebarWidth}
          error={foundation ? error : null}
          onDismiss={() => setError(null)}
        />
        <Box
          className="workspace-page"
          css={{
            display: 'flex',
            flexDirection: 'column',
            flex: '1',
            minWidth: '0',
            minHeight: '0',
          }}
        >
          {configuring && (
            <SetupHeader
              importControl={
                !hasLibrary &&
                !foundation?.librarySetupRequired &&
                !selected &&
                foundation &&
                preferences &&
                section === 'Photos' && (
                  <PhotoImport
                    disabled={busy}
                    onSelected={(selection) => setSelected({ ...selection, importReadOnly: true })}
                  />
                )
              }
              hasLibrary={hasLibrary && Boolean(preferences)}
              section={section}
              busy={busy}
              jobsControl={jobsControl}
              onChoose={selected?.importReadOnly ? undefined : () => void chooseFolder()}
            />
          )}

          <NotesDraftScope key={foundation?.catalogId ?? 'connecting'}>
            <WorkspaceContent
              focusHostname={page === 'Hostname'}
              onHostname={() => {
                setSettingsId(null);
                setSection('Hostname');
              }}
              startBackups={startBackups}
              onStructure={() => setSection('Structure Formatter')}
              onStructureLock={setStructureLocked}
              onShowIssues={openActivity}
              mapState={mapState}
              onMapState={setMapState}
              libraryLaunch={libraryLaunch}
              onReturnToMap={() => setSection('Map')}
              onShowLibrary={(query, selectedId) => {
                setLibraryLaunch((previous) => ({
                  query,
                  selectedId,
                  generation: (previous?.generation ?? 0) + 1,
                }));
                setSection('Photos');
              }}
              app={app}
              settings={settings}
              jobsControl={jobsControl}
              section={section}
              onSettings={(id) => {
                setSettingsId(id);
                setSection('Settings');
              }}
              onDefaultsSaved={() => setNavigationOverride(null)}
            />
            {status && hasLibrary && (
              <People
                setupScan={{
                  ready: queue.faceReady,
                  take: () => app.takeService('faces'),
                  onError: app.showError,
                }}
                queueState={
                  status.activityQueue?.find((entry) => entry.id.startsWith('faces:'))?.state
                }
                catalogId={foundation?.catalogId}
                active={section === 'People' && !configuring}
                roots={status.roots}
                onRefresh={refresh}
              />
            )}
          </NotesDraftScope>
        </Box>
        {activity && (
          <ActivityDrawer
            setupTasks={
              queue.count > 0 && (
                <SetupTasks
                  pending={app.pending}
                  onRemove={app.takeService}
                  locked={structureLocked || Boolean(selected)}
                  onOpen={(target) => {
                    closeActivity();
                    setSection(target);
                  }}
                />
              )
            }
            status={status}
            onRefresh={refresh}
            initialIssueJobId={activity.issueJobId}
            onClose={closeActivity}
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
      </chakra.main>
    </Box>
  );
}

function NotesDraftScope({ children }: { children: ReactNode }) {
  const [drafts] = useState(() => new Map<string, NotesDraft>());
  return <NotesDraftContext.Provider value={drafts}>{children}</NotesDraftContext.Provider>;
}

function NavigationToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? 'Expand navigation' : 'Collapse navigation';
  return (
    <Button
      className="sidebar-toggle"
      aria-label={label}
      title={label}
      aria-expanded={!collapsed}
      aria-controls="app-sidebar"
      onClick={onToggle}
    >
      <AppIcon icon={collapsed ? PanelLeftOpen : PanelLeftClose} />
      <Text as="span" className="nav-label">
        {collapsed ? 'Expand' : 'Collapse'}
      </Text>
    </Button>
  );
}

const navigationIcons = {
  Photos: ImageIcon,
  Folders: Folder,
  Tags,
  Shared: Share2,
  Map: MapIcon,
  Utilities: SlidersHorizontal,
  Duplicates: Copy,
  People: UsersRound,
  Integrity: ShieldCheck,
  Storage: HardDrive,
  Backup: HardDriveDownload,
  'Folder Sync': ArrowRightLeft,
  Devices: Smartphone,
  'Structure Formatter': Settings,
  Settings,
} satisfies Record<AppSection | 'Map' | 'Utilities', LucideIcon>;

function NavigationIcon({ section }: { section: keyof typeof navigationIcons }) {
  return <AppIcon icon={navigationIcons[section]} />;
}

function Sidebar({
  locked,
  backupActive,
  folderSyncActive,
  hasLibrary,
  version,
  section,
  onNavigate,
  collapsed,
  onToggleNavigation,
  jobsControl,
}: {
  locked: boolean;
  jobsControl: ReactNode;
  hasLibrary: boolean;
  backupActive: boolean | undefined;
  folderSyncActive: boolean | undefined;
  version: string | undefined;
  section: AppSection;
  onNavigate: (section: AppSection) => void;
  collapsed: boolean;
  onToggleNavigation: () => void;
}) {
  return (
    <chakra.aside
      id="app-sidebar"
      inert={locked}
      className="sidebar"
      css={{
        minHeight: '0',
        overflow: 'hidden',
        overscrollBehaviorY: 'contain',
        background: '{colors.bg.sidebar}',
        borderRight: '1px solid {colors.border}',
        padding: '0',
        display: 'flex',
        flexDirection: 'column',
        '--nav-inset': '14px',
        '@media (max-width: 850px)': {
          '--nav-inset': '8px',
          '& nav[aria-label] button': { paddingInline: '6px', gap: '6px' },
          '& .nav-label': { whiteSpace: 'normal' },
        },
        '& nav': { display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '0px' },
        '& nav[aria-label] button': {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          background: 'transparent',
          border: '0',
          textAlign: 'left',
          color: '{colors.fg.muted}',
          fontWeight: '450',
          paddingBlock: '8px',
          paddingInline: '12px',
          _focusVisible: { outlineOffset: '2px' },
          minHeight: 'var(--control-height)',
          gap: '12px',
          position: 'relative',
          flexShrink: '0',
        },
        "& nav[aria-label] button[aria-current='page']": {
          background: '{colors.bg.navigation}',
          color: 'brand.solid',
          fontWeight: '600',
        },
        '& nav svg': { flexShrink: '0' },
        "& nav button[aria-current='page'] svg": { color: '{colors.brand.solid}' },
        "& nav button:hover:enabled:not([aria-current='page'])": {
          color: 'var(--stillharbour-colors-fg, {colors.fg})',
          background: '{colors.bg.subtle}',
        },
        '& > nav': { flex: '1', minHeight: '0', overflowY: 'auto', scrollPaddingBlock: '8px' },
        userSelect: 'none',
        WebkitUserSelect: 'none',
        '& .nav-label': {
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          minWidth: '0',
        },
      }}
      aria-label="Stillharbour"
      onContextMenu={(event) => event.preventDefault()}
    >
      <Box
        height="appHeader"
        minHeight="appHeader"
        maxHeight="appHeader"
        borderBottom="1px solid {colors.border}"
        className="brand"
        css={{
          display: 'flex',
          gap: '10px',
          alignItems: 'center',
          paddingInlineStart: '18px',
          paddingInlineEnd: '2',
          fontWeight: '600',
          letterSpacing: '-0.01em',
          '& img': { objectFit: 'contain' },
          '& small': {
            display: 'block',
            marginTop: '4px',
            fontSize: 'xs',
            lineHeight: '16px',
            fontWeight: '400',
            letterSpacing: '0',
            color: '{colors.fg.muted}',
          },
          '@media (max-width: 850px)': {
            gap: '8px',
            paddingInline: '12px',
            '& img': { width: '28px', height: '30px' },
            '& small': { display: 'none' },
            '& .brand-version': { display: 'block', marginTop: '4px' },
          },
          flexShrink: '0',
          paddingBlock: '0',
          boxSizing: 'border-box',
        }}
      >
        <Image src={logo} alt="" htmlWidth={32} htmlHeight={34} />
        <Text as="span" m="0" gap={0} lineHeight={1}>
          <Text fontSize="md" m="0" as="span">
            Stillharbour
          </Text>
          {version && (
            <>
              {' '}
              <Text
                as="span"
                className="brand-version"
                css={{
                  fontSize: 'xs',
                  fontWeight: '400',
                  color: '{colors.fg.muted}',
                  whiteSpace: 'nowrap',
                }}
                aria-label="Application version"
              >
                {version}
              </Text>
            </>
          )}
          <small>Your media library organizer.</small>
        </Text>
      </Box>
      <Box as="nav" aria-label="Main navigation" py="4" px="var(--nav-inset)">
        {hasLibrary ? (
          <>
            <Box
              className="nav-group"
              css={{
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
              role="group"
              aria-label="Collection"
            >
              {(['Photos', 'Folders', 'Tags', 'Shared'] as const).map((item) => (
                <Button
                  key={item}
                  aria-label={item === 'Tags' ? 'Albums / Tags' : item}
                  title={collapsed ? (item === 'Tags' ? 'Albums / Tags' : item) : undefined}
                  aria-current={section === item ? 'page' : undefined}
                  onClick={() => {
                    onNavigate(item);
                  }}
                >
                  <NavigationIcon section={item} />
                  <Text as="span" className="nav-label">
                    {item === 'Tags' ? 'Albums / Tags' : item}
                  </Text>
                </Button>
              ))}
              <Button
                aria-label="Map"
                title={collapsed ? 'Map' : undefined}
                aria-current={section === 'Map' ? 'page' : undefined}
                onClick={() => onNavigate('Map')}
              >
                <NavigationIcon section="Map" />
                <Text as="span" className="nav-label">
                  Map
                </Text>
              </Button>
            </Box>
            <Box
              className="nav-group"
              css={{
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
              role="group"
              aria-label="Utilities"
            >
              <Box
                className="nav-group-label"
                css={{
                  color: '{colors.fg.muted}',
                  fontSize: 'xs',
                  fontWeight: '500',
                  margin: '20px 12px 4px',
                }}
              >
                Utilities
              </Box>
              {utilities.map((item) => {
                const monitored = item === 'Backup' || item === 'Folder Sync' || item === 'Devices';
                const active =
                  item === 'Backup'
                    ? backupActive
                    : item === 'Folder Sync'
                      ? folderSyncActive
                      : false;
                const activity =
                  active === undefined ? 'Status unavailable' : active ? 'Active' : 'Inactive';
                return (
                  <Button
                    key={item}
                    aria-label={item}
                    title={monitored ? item + ' · ' + activity : item}
                    aria-description={monitored ? activity : undefined}
                    position="relative"
                    aria-current={section === item ? 'page' : undefined}
                    onClick={() => onNavigate(item)}
                  >
                    <NavigationIcon section={item} />
                    <Text as="span" className="nav-label">
                      {item}
                    </Text>
                    {monitored && (
                      <Box
                        as="span"
                        aria-hidden="true"
                        data-activity={activity}
                        boxSize="2"
                        flexShrink="0"
                        borderRadius="full"
                        bg={active ? 'mint.fg' : 'fg.muted'}
                        ml="auto"
                        position={collapsed ? 'absolute' : 'static'}
                        right="1"
                        top="1"
                      />
                    )}
                  </Button>
                );
              })}
            </Box>
          </>
        ) : (
          <Button
            aria-label="Library"
            title={collapsed ? 'Library' : undefined}
            onClick={() => onNavigate('Photos')}
            aria-current={section === 'Photos' ? 'page' : undefined}
          >
            <AppIcon icon={LayoutGrid} />
            <Text as="span" className="nav-label">
              Library
            </Text>
          </Button>
        )}
      </Box>
      <Box
        as="footer"
        className="sidebar-footer"
        css={{
          flexShrink: '0',
          marginTop: 'auto',
          paddingTop: '16px',
          borderTop: '1px solid {colors.border}',
          '& nav': { marginTop: '0' },
          '& .jobs-trigger': { justifyContent: 'flex-start', width: '100%' },
          '& .jobs-count': { position: 'static', marginLeft: 'auto' },
        }}
        py="4"
        px="var(--nav-inset)"
      >
        <chakra.nav aria-label="Workspace actions">
          {jobsControl}
          {(['Settings'] as const).map((item) => (
            <Button
              key={item}
              aria-label={item}
              title={item}
              aria-current={section === item ? 'page' : undefined}
              onClick={() => onNavigate(item)}
            >
              <NavigationIcon section={item} />
              <Text as="span" className="nav-label">
                {item}
              </Text>
            </Button>
          ))}
          <NavigationToggle collapsed={collapsed} onToggle={onToggleNavigation} />
        </chakra.nav>
      </Box>
    </chakra.aside>
  );
}

function LibraryWelcome({
  creating,
  hasLibrary,
  busy,
  disabled,
  onChoose,
  onImportLibrary,
}: {
  creating: boolean;
  hasLibrary: boolean;
  busy: boolean;
  disabled: boolean;
  onChoose: () => void;
  onImportLibrary: () => void;
}) {
  return (
    <chakra.section
      className="welcome"
      css={{
        textAlign: 'center',
        maxWidth: '570px',
        margin: '0 auto',
        '& h2': { fontSize: '2xl', fontWeight: '600', marginInline: 'auto' },
        '@media (max-height: 620px)': {
          paddingBottom: '64px',
          '& h2': { fontSize: 'xl' },
          '& .folder-mark': { marginBottom: '12px' },
        },
      }}
      aria-labelledby="welcome-title"
    >
      <Box className="folder-mark" mb="5">
        <LibraryFolder />
      </Box>
      <Heading as="h2" unstyled id="welcome-title">
        {hasLibrary ? 'Add another library folder.' : 'A home for the moments you keep.'}
      </Heading>
      <Text
        className="welcome-description"
        css={{
          color: '{colors.fg.muted}',
          fontSize: '14px',
          lineHeight: '1.6',
          maxWidth: '44ch',
          margin: '12px auto 0',
          textWrap: 'balance',
        }}
      >
        {hasLibrary
          ? 'Choose a photo folder, then review the scan settings. Your originals stay in place.'
          : creating
            ? 'Choose an empty local folder and a folder structure. After creation, import photos from existing folders. Your originals stay in place.'
            : 'Import a photo folder to index it in place. Your originals stay where they are.'}
      </Text>
      <Button className="primary" mt="6" onClick={onChoose} disabled={disabled}>
        {busy ? 'Please wait…' : creating ? 'Choose an empty folder' : 'Choose a folder'}
      </Button>
      <Box mt="3">
        <Button variant="outline" onClick={onImportLibrary} disabled={disabled}>
          Import existing library
        </Button>
        <Text fontSize="sm" color="fg.muted" mt="2">
          Add a Stillharbour library’s Photos folder in place. Its original catalog stays separate.
        </Text>
      </Box>
    </chakra.section>
  );
}

function LibraryOnboarding({
  creating,
  defaults,
  hasLibrary,
  selected,
  root,
  busy,
  disabled,
  onChoose,
  onImportLibrary,
  onSave,
  onCancel,
  onError,
}: {
  creating: boolean;
  hasLibrary: boolean;
  selected: (DirectorySelection & { importReadOnly?: true }) | null;
  root: LibraryRoot | undefined;
  busy: boolean;
  disabled: boolean;
  onChoose: () => void;
  onImportLibrary: () => void;
  defaults: import('../../bindings').AppPreferences;
  onSave: (label: string, mode: RootMode, filter: ScanFilter) => Promise<void>;
  onCancel: () => void;
  onError: (error: unknown) => void;
}) {
  return (
    <Box
      className="workspace"
      css={{
        flexShrink: '0',
        width: 'min(100%, 920px)',
        padding: '32px 48px',
        margin: 'auto',
        '@media (max-width: 850px)': { padding: '24px' },
      }}
    >
      {!root && !selected && (
        <LibraryWelcome
          creating={creating}
          hasLibrary={hasLibrary}
          busy={busy}
          disabled={disabled}
          onChoose={onChoose}
          onImportLibrary={onImportLibrary}
        />
      )}{' '}
      {(selected || root) && (
        <RootSetup
          key={root?.id ?? selected?.id}
          importReadOnly={Boolean(selected?.importReadOnly)}
          defaults={defaults}
          selected={selected ?? undefined}
          root={root}
          busy={busy}
          onSave={onSave}
          onCancel={onCancel}
          onError={onError}
        />
      )}
    </Box>
  );
}

function SetupHeader({
  importControl,
  jobsControl,
  hasLibrary,
  section,
  busy,
  onChoose,
}: {
  hasLibrary: boolean;
  section: AppSection;
  importControl: ReactNode;
  jobsControl: ReactNode;
  busy: boolean;
  onChoose: (() => void) | undefined;
}) {
  return (
    <PageHeader>
      <chakra.header
        className="toolbar"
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
        }}
      >
        <Heading as="h1" unstyled>
          {section === 'Settings'
            ? 'Settings'
            : hasLibrary
              ? section === 'Tags'
                ? 'Albums / Tags'
                : section
              : 'Your library'}
        </Heading>
        <Box className="header-actions" css={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {importControl}
          {hasLibrary && onChoose && (
            <Button onClick={onChoose} disabled={busy}>
              Add folder
            </Button>
          )}
          {jobsControl}
        </Box>
      </chakra.header>
    </PageHeader>
  );
}

function WorkspaceContent({
  focusHostname,
  onHostname,
  startBackups,
  onStructure,
  onStructureLock,
  onShowIssues,
  mapState,
  onMapState,
  libraryLaunch,
  onShowLibrary,
  onReturnToMap,
  jobsControl,
  app,
  settings,
  section,
  onDefaultsSaved,
  onSettings,
}: {
  focusHostname: boolean;
  onHostname: () => void;
  startBackups: boolean;
  onStructure: () => void;
  onStructureLock: (locked: boolean) => void;
  onShowIssues: (jobId: string) => void;
  mapState: MapBrowseState;
  onMapState: (state: MapBrowseState) => void;
  libraryLaunch: LibraryLaunch | null;
  onShowLibrary: (query: AssetQuery, selectedId: string | null) => void;
  onReturnToMap: () => void;
  jobsControl: ReactNode;
  app: ReturnType<typeof useFoundation>;
  settings: ReturnType<typeof usePreferences>;
  section: AppSection;
  onDefaultsSaved: () => void;
  onSettings: (id: string | null) => void;
}) {
  const [activeAlbum, setActiveAlbum] = useState<AlbumSummary | null>(null);
  const [shareAlbum, setShareAlbum] = useState(false);
  const [addingAlbum, setAddingAlbum] = useState<CatalogCollection | null>(null);
  const preferences = settings.preferences;
  if (!app.foundation || !preferences) {
    const connectionError = !app.foundation ? app.error : null;
    const errors = [...new Set([connectionError, settings.error].filter(Boolean))];
    if (!errors.length)
      return (
        <Box role="status" m="auto" p="6" color="fg.muted">
          {app.foundation ? 'Loading settings…' : 'Connecting to your library…'}
        </Box>
      );
    return (
      <Box role="alert" m="auto" p="6" maxW="lg" textAlign="center" overflowWrap="anywhere">
        <AppIcon icon={CircleAlert} size={36} />
        <Heading as="h2" unstyled mt="4" fontSize="xl">
          {connectionError ? 'Couldn’t connect to your library' : 'Couldn’t load settings'}
        </Heading>
        {errors.map((message) => (
          <Text key={message} color="fg.secondary" whiteSpace="pre-wrap" textWrap="balance">
            {message}
          </Text>
        ))}
        <Button
          className="primary"
          mt="3"
          onClick={() => {
            if (connectionError) app.reconnect();
            if (settings.error) settings.retry();
          }}
        >
          {connectionError ? 'Reconnect' : 'Retry settings'}
        </Button>
      </Box>
    );
  }
  const {
    status,
    selected,
    busy,
    loading,
    foundation,
    showError,
    save,
    settingsId,
    setSelected,
    setSettingsId,
    chooseFolder,
    refresh,
    rescan,
  } = app;
  const hasLibrary = Boolean(status?.roots.length);
  const importExisting = () => void app.addExistingLibrary(() => onSettings(null));
  if (selected && foundation.librarySetupRequired && !hasLibrary)
    return (
      <Box
        className="workspace"
        w="full"
        maxW="3xl"
        mx="auto"
        mt="0"
        p={{ base: '4', md: '8' }}
        flexShrink="0"
      >
        <FirstRunWizard
          key={selected.id}
          catalogId={foundation.catalogId ?? null}
          selected={selected}
          busy={busy}
          defaults={preferences}
          onError={showError}
          onCancel={() => setSelected(null)}
          onFinish={([label, , filter], layout, commit) =>
            app.create(label, filter, layout, commit)
          }
        />
      </Box>
    );
  if (selected || (!hasLibrary && section !== 'Settings'))
    return (
      <LibraryOnboarding
        creating={Boolean(foundation.librarySetupRequired)}
        defaults={preferences}
        hasLibrary={hasLibrary}
        selected={selected}
        root={undefined}
        busy={busy}
        disabled={loading || !foundation || busy}
        onChoose={() => void chooseFolder()}
        onImportLibrary={importExisting}
        onSave={save}
        onCancel={() => {
          setSelected(null);
          setSettingsId(null);
        }}
        onError={showError}
      />
    );
  if (section === 'Settings')
    return (
      <SettingsScreen
        focusHostname={focusHostname}
        onImportLibrary={importExisting}
        importedId={app.importedId}
        onStructure={onStructure}
        needsLibrary={Boolean(foundation.librarySetupRequired)}
        catalogId={foundation?.catalogId ?? null}
        onSaveImportDestination={async (rootId) => {
          if (!foundation) throw new Error('Open a catalog before saving its import destination.');
          const value = await libraryData(
            {
              kind: 'organization_import_destination_set',
              catalog_id: foundation.catalogId,
              root_id: rootId,
            },
            'organization_import_destination',
          );
          await refresh();
          return value;
        }}
        jobsControl={jobsControl}
        preferences={preferences}
        status={status}
        onSave={async (value) => {
          const saved = await settings.save(value);
          onDefaultsSaved();
          return saved;
        }}
        onAddFolder={() => void chooseFolder()}
        onRelink={chooseFolder}
        initialRootId={settingsId}
        onRefresh={refresh}
        onShowIssues={onShowIssues}
        onRescan={rescan}
        onMaintenance={async () => {
          await refresh();
          settings.retry();
        }}
        locationBusy={busy}
        onError={showError}
      />
    );
  // People stays mounted alongside the routed pages for the lifetime of this catalog.
  if (section === 'People') return null;
  if (section === 'Shared') return status ? <SharedPage /> : null;
  if (section === 'Structure Formatter')
    return status ? (
      <StructureFormatter
        onLockChange={onStructureLock}
        initialLayout={foundation.initialLayout}
        onBack={() => onSettings(null)}
        key={foundation?.catalogId ?? 'catalog'}
        status={status}
        catalogId={foundation?.catalogId ?? null}
      />
    ) : null;
  if (section === 'Backup' || section === 'Folder Sync' || section === 'Devices')
    return status ? (
      <BackupScreen
        onHostname={onHostname}
        onProfileSaved={() => app.takeService('backup')}
        startBackups={startBackups}
        page={section}
        key={section + String(startBackups) + (foundation?.catalogId ?? 'catalog')}
        status={status}
        catalogId={foundation?.catalogId ?? null}
        jobsControl={jobsControl}
      />
    ) : null;
  if (section === 'Map')
    return status ? (
      <MapScreen
        photoWheelAction={preferences.photoWheelAction}
        status={status}
        state={mapState}
        onState={onMapState}
        onShowLibrary={onShowLibrary}
        jobsControl={jobsControl}
      />
    ) : null;
  if ((section === 'Duplicates' || section === 'Integrity' || section === 'Storage') && status)
    return (
      <InspectionScreen
        navigationControl={null}
        key={`${foundation?.catalogId ?? 'catalog'}:${section}`}
        section={section}
        status={status}
        jobsControl={jobsControl}
      />
    );
  if (section === 'Duplicates' || section === 'Integrity' || section === 'Storage') return null;
  if (section === 'Folders' && status)
    return (
      <FolderExplorer
        photoWheelAction={preferences.photoWheelAction}
        jobsControl={jobsControl}
        status={status}
        onError={showError}
        onRefresh={refresh}
      />
    );
  if (section === 'Tags' && status && !activeAlbum)
    return (
      <AlbumsPage
        onBrowse={(query) => onShowLibrary(query, null)}
        status={status}
        jobsControl={jobsControl}
        onOpen={setActiveAlbum}
        onRefresh={refresh}
      />
    );
  const album = section === 'Tags' ? activeAlbum : null;
  return (
    status && (
      <>
        <LibraryScreen
          onImport={(selection) => {
            setSelected({ ...selection, importReadOnly: true });
            setSettingsId(null);
          }}
          onShowIssues={onShowIssues}
          key={album?.id ?? libraryLaunch?.generation ?? 'library'}
          initialQuery={album?.query ?? libraryLaunch?.query}
          albumControls={
            album ? (
              <Box
                className="album-detail-bar"
                css={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'clamp(8px, 2%, 16px)',
                  padding: '12px clamp(16px, 3%, 24px)',
                  borderBottom: '1px solid {colors.border}',
                  '& > button': { flexShrink: 0 },
                  '& > div': { flex: '1', minWidth: '0' },
                  '& h2': {
                    fontSize: '18px',
                    fontWeight: '500',
                    margin: '0 0 4px',
                    overflowWrap: 'anywhere',
                  },
                  '& span': { fontSize: '12px', color: '{colors.fg.muted}' },
                }}
              >
                <Button onClick={() => setActiveAlbum(null)}>
                  <AppIcon icon={ArrowLeft} size={16} /> All albums
                </Button>
                <Box>
                  <Heading as="h2" unstyled lineClamp={2} title={album.name}>
                    <bdi>{album.name}</bdi>
                  </Heading>
                  <Text as="span">
                    {album.fromTags
                      ? 'From tags · Collected automatically from photo tags'
                      : 'Custom album'}
                  </Text>
                </Box>
                <Button type="button" onClick={() => setShareAlbum(true)}>
                  Share album
                </Button>
                {!album.fromTags && (
                  <Button
                    onClick={() => {
                      void metadata({ kind: 'collections' }, 'collections')
                        .then((items) => {
                          const current = items.find((c) => c.id === album.id && !c.archived);
                          if (current) setAddingAlbum(current);
                          else
                            showError(
                              new Error('This album is no longer available. Return to all albums.'),
                            );
                        })
                        .catch(showError);
                    }}
                  >
                    Add photos
                  </Button>
                )}
              </Box>
            ) : undefined
          }
          initialSelectedId={album ? null : (libraryLaunch?.selectedId ?? null)}
          onReturnToMap={!album && libraryLaunch ? onReturnToMap : undefined}
          catalogId={foundation?.catalogId ?? null}
          jobsControl={jobsControl}
          defaults={preferences}
          status={status}
          section={section}
          onError={showError}
          onRefresh={refresh}
          onSettings={onSettings}
        />
        {shareAlbum && album && (
          <ShareDialog
            catalogId={foundation?.catalogId ?? null}
            source={{ kind: 'album', query: album.query, count: album.photoCount }}
            onClose={() => setShareAlbum(false)}
          />
        )}
        {addingAlbum && album && (
          <AlbumEditor
            status={status}
            album={addingAlbum}
            onClose={() => setAddingAlbum(null)}
            onSaved={() => {
              setAddingAlbum(null);
              void refresh();
            }}
          />
        )}
      </>
    )
  );
}
