import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/components/App';
import type { ReactNode } from 'react';
import { readSetup, saveSetup } from '@/utils/setup-preferences';
import { defaultQuery } from '../../library/model';
import { PreparationBanner } from '@/components/PreparationBanner';
import type { AlbumSummary, AssetQuery, LibraryStatus, ScanJob } from '../../bindings';
import { mapPhotoQuery, type MapBrowseState } from '../../map/state';
import { fixtureAsset, fixturePreferences } from '../../library/__tests__/fixtures';
import {
  createLibrary,
  importLibrary,
  checkMobileHost,
  openImportLink,
  getStatus,
  library,
  libraryData,
  pickDirectory,
  getPreferences,
} from '../../ipc';

vi.mock('@/components/MapScreen', () => ({
  MapScreen: ({
    state,
    onShowLibrary,
  }: {
    state: MapBrowseState;
    onShowLibrary: (query: AssetQuery, id: string | null) => void;
  }) => <button onClick={() => onShowLibrary(mapPhotoQuery(state), null)}>Show in photos</button>,
}));
vi.mock('@/components/LibraryScreen', () => ({
  LibraryScreen: ({
    initialQuery,
    onReturnToMap,
    albumControls,
    status,
    onRefresh,
    onShowIssues,
  }: {
    initialQuery?: AssetQuery;
    onReturnToMap?: () => void;
    albumControls?: ReactNode;
    status: LibraryStatus;
    onRefresh: () => Promise<void>;
    onShowIssues: (jobId: string) => void;
  }) => (
    <div>
      <PreparationBanner
        status={status}
        rootId={null}
        onRefresh={onRefresh}
        onShowIssues={onShowIssues}
      />
      <output aria-label="Photo query">
        {initialQuery?.albumId
          ? 'Album photos'
          : initialQuery?.mapBounds
            ? 'Map area'
            : 'All photos'}
      </output>
      {albumControls}
      {onReturnToMap && <button onClick={onReturnToMap}>Return to map</button>}
    </div>
  ),
}));
vi.mock('@/components/AlbumsPage', () => ({
  AlbumsPage: ({ onOpen }: { onOpen: (album: AlbumSummary) => void }) => (
    <button
      onClick={() =>
        onOpen({
          id: 'album',
          name: 'Generated album',
          fromTags: false,
          version: 1,
          photoCount: 1,
          covers: [],
          query: { ...defaultQuery, albumId: 'album' },
        })
      }
    >
      Open generated album
    </button>
  ),
}));
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  createLibrary: vi.fn(),
  importLibrary: vi.fn(),
  checkMobileHost: vi.fn(),
  openImportLink: vi.fn(),
  getStatus: vi.fn(),
  getPreferences: vi.fn(),
  pickDirectory: vi.fn(),
  library: vi.fn(),
  libraryData: vi.fn(),
}));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };

  localStorage.removeItem('stillharbour.setup.v1.fixture');
  localStorage.removeItem('stillharbour.structure.v1.fixture');
  localStorage.removeItem('stillharbour.open-backup.fixture');
  vi.mocked(createLibrary).mockReset().mockResolvedValue('fixture');
  vi.mocked(importLibrary).mockReset().mockResolvedValue(null);
  vi.mocked(getPreferences).mockReset().mockResolvedValue(fixturePreferences());
  vi.mocked(getStatus).mockReset().mockResolvedValue({
    name: 'Stillharbour',
    version: '0.1.0',
    milestone: 'M1',
    sqliteVersion: '3.54.1',
    catalogId: 'fixture',
    catalogSchema: 2,
    originalMutationsEnabled: false,
  });
  vi.mocked(libraryData).mockReset().mockResolvedValue({
    roots: [],
    jobs: [],
    revision: '0',
    previewGeneration: '0',
    metadataAvailable: true,
    previewAvailable: true,
  });
  vi.mocked(library).mockReset().mockResolvedValue({ kind: 'done' });
  vi.mocked(pickDirectory).mockReset();
});
async function startCreation() {
  const status = await getStatus();
  vi.mocked(getStatus).mockResolvedValue({ ...status, librarySetupRequired: true });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Choose an empty folder' }));
  await screen.findByText('Selected folder');
  expect(screen.queryByRole('switch', { name: 'Read only' })).not.toBeInTheDocument();
}
async function ready() {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeEnabled(),
  );
}
describe('native library onboarding', () => {
  it('imports in place as read only even with managed defaults, only after review', async () => {
    vi.mocked(pickDirectory).mockResolvedValueOnce({
      id: 'picked-folder',
      displayPath: '/generated/Holiday',
      identityAvailable: true,
    });
    render(<App />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Folder' }));
    expect(await screen.findByText('Review import')).toBeVisible();
    const mode = screen.getByRole('switch', { name: 'Read only' });
    expect(mode).toBeChecked();
    expect(mode).toBeDisabled();
    expect(library).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Start scanning' }));
    await waitFor(() =>
      expect(library).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'save_and_scan',
          selection_id: 'picked-folder',
          mode: 'referenced',
          label: 'Holiday',
        }),
      ),
    );
  });
  it('shows a native failure and retries without presenting a working library', async () => {
    vi.mocked(getStatus).mockRejectedValueOnce(new Error('Desktop connection unavailable.'));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Desktop connection unavailable.');
    expect(screen.queryByRole('button', { name: 'Choose a folder' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activity' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await ready();
  });
  it('offers one persistent retry for a shared connection and settings failure', async () => {
    const failure = new Error('Desktop app unavailable');
    vi.mocked(getStatus).mockRejectedValueOnce(failure);
    vi.mocked(getPreferences).mockRejectedValueOnce(failure);
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(failure.message);
    expect(screen.getAllByText(failure.message)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Retry settings' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await ready();
    expect(getPreferences).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('replaces the welcome with the selected form and waits for explicit Save', async () => {
    vi.mocked(pickDirectory)
      .mockResolvedValueOnce({
        id: 'native-id',
        displayPath: '/fixture/港\nphoto',
        identityAvailable: true,
      })
      .mockResolvedValueOnce(null);
    render(<App />);
    await ready();
    expect(screen.getByRole('heading', { name: 'A home for the moments you keep.' })).toBeVisible();
    expect(document.querySelector('.folder-mark')).toBeVisible();
    expect(document.querySelector('.empty-library-art')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
    await screen.findByText('Review import');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Library name' })).toHaveFocus(),
    );
    expect(screen.getByText('Not scanned')).toBeVisible();
    expect(library).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Choose a folder' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'A home for the moments you keep.' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Local by design.')).not.toBeInTheDocument();
    const version = screen.getByLabelText('Application version');
    expect(version).toHaveTextContent('0.1.0');
    expect(version.closest('.brand')).toHaveTextContent('Stillharbour 0.1.0');
    expect(version.closest('.sidebar-footer')).toBeNull();
    expect(screen.getByText('/fixture/港 photo', { exact: false })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Save & Start scanning' }));
    await waitFor(() =>
      expect(library).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'save_and_scan',
          selection_id: 'native-id',
          mode: 'referenced',
        }),
      ),
    );
    expect(vi.mocked(library).mock.calls[0]?.[0]).not.toHaveProperty('path');
  });
  it('retains the selected folder and reports a failed save without fake success', async () => {
    vi.mocked(pickDirectory).mockResolvedValue({
      id: 'selected',
      displayPath: 'Generated test folder',
      identityAvailable: true,
    });
    vi.mocked(library).mockRejectedValue({
      code: 'CONFLICT',
      message: 'This folder overlaps an existing library.',
    });
    render(<App />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save & Start scanning' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This folder overlaps an existing library.',
    );
    expect(screen.getByText('Not scanned')).toBeVisible();
    expect(localStorage.getItem('stillharbour.setup.v1.fixture')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save & Start scanning' })).toBeEnabled();
  });
  it('keeps identity-unsupported folders out of the scanner', async () => {
    vi.mocked(pickDirectory).mockResolvedValue({
      id: 'unsupported',
      displayPath: 'Unverified volume',
      identityAvailable: false,
    });
    render(<App />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
    expect(await screen.findByRole('button', { name: 'Save & Start scanning' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Scanning is unavailable for this folder');
    expect(screen.getByRole('alert')).toHaveTextContent('ordinary local NTFS');
    expect(
      screen.getByRole('button', { name: 'Save & Start scanning' }),
    ).toHaveAccessibleDescription(/cannot verify folder identity/);
    expect(library).not.toHaveBeenCalled();
  });
});

it('returns to the folder chooser when the selected form is canceled', async () => {
  vi.mocked(pickDirectory).mockResolvedValue(selectedDirectory());
  render(<App />);
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeVisible();
  expect(screen.queryByText('Selected folder')).not.toBeInTheDocument();
});
function selectedDirectory() {
  return { id: 'generated', displayPath: 'Generated library', identityAvailable: true };
}

it('offers Settings before adding a folder without starting a scan', async () => {
  render(<App />);
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(await screen.findByRole('heading', { name: 'Settings' })).toHaveFocus();
  expect(screen.getByRole('heading', { name: 'Library locations' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Settings' }).closest('footer')).toHaveClass(
    'sidebar-footer',
  );
  expect(library).not.toHaveBeenCalled();
});
it('keeps failed settings explicit and retries without silently using defaults', async () => {
  vi.mocked(getPreferences).mockRejectedValueOnce(new Error('Saved settings could not be read'));
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Saved settings could not be read');
  expect(screen.queryByRole('button', { name: 'Choose a folder' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry settings' }));
  await ready();
});

it('opens scan issues from the banner and returns to the same control without changing ordinary Activity navigation', async () => {
  const job: ScanJob = {
    id: 'scan-1',
    rootId: 'generated',
    state: 'running',
    discovered: 45,
    indexed: 30,
    skipped: 1,
    errors: 1,
    message: 'Scanning',
    startedAt: '2026-12-20',
  };
  registerLibraryForNavigation([job]);
  render(<App />);
  const issues = await screen.findByRole('button', { name: 'View 1 scan issue in Activity' });
  vi.mocked(libraryData).mockResolvedValueOnce({
    job,
    entries: [
      { kind: 'skipped', path: 'hidden.jpg', message: 'Hidden file excluded' },
      { kind: 'issue', path: 'empty.png', message: 'This file is empty.' },
    ],
  });
  issues.focus();
  fireEvent.click(issues);
  expect(await screen.findByText('This file is empty.')).toBeVisible();
  expect(screen.queryByText('Hidden file excluded')).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Issues' })).toBeChecked();
  expect(libraryData).toHaveBeenCalledWith({ kind: 'job_details', job_id: job.id }, 'job_details');
  const jobs = screen.getByRole('button', { name: 'Activity' });
  expect(jobs).toHaveAccessibleDescription('1 unfinished task');
  expect(jobs.querySelector('.jobs-count')).toHaveTextContent('1');
  fireEvent.click(screen.getByRole('button', { name: 'Close activity' }));
  await waitFor(() => expect(issues).toHaveFocus());
  fireEvent.click(jobs);
  expect(screen.getByRole('button', { name: 'Details' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('This file is empty.')).not.toBeInTheDocument();
});

it('opens the Activity drawer above Settings and returns to the retained page', async () => {
  render(<App />);
  await ready();
  const jobs = screen.getByRole('button', { name: 'Activity' });
  expect(jobs.closest('header')).toBeNull();
  expect(jobs.closest('.sidebar-footer')).not.toBeNull();
  expect(
    jobs.compareDocumentPosition(screen.getByRole('button', { name: 'Settings' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const settingsHeading = screen.getByRole('heading', { name: 'Settings' });
  const main = screen.getByRole('main');
  main.scrollTop = 155;
  fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
  expect(main.scrollTop).toBe(155);
  expect(screen.getByRole('heading', { name: 'Activity', level: 1 })).toHaveFocus();
  const dialog = screen.getByRole('dialog', { name: 'Activity' });
  expect(jobs).toHaveAttribute('aria-expanded', 'true');
  expect(jobs).toHaveAttribute('aria-haspopup', 'dialog');
  expect(screen.getByText('No recent activity.')).toBeVisible();
  expect(settingsHeading).toBeVisible();
  expect(jobs.querySelector('.jobs-count')).toBeNull();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(dialog).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Activity' })).toHaveFocus());
  expect(screen.getByRole('heading', { name: 'Settings' })).toBe(settingsHeading);
  expect(settingsHeading).toBeVisible();
  expect(main.scrollTop).toBe(155);
});

it('keeps the navigation toggle in the sidebar menu across collapse and page changes', async () => {
  render(<App />);
  await ready();
  const collapse = screen.getByRole('button', { name: 'Collapse navigation' });
  const menu = screen.getByRole('navigation', { name: 'Workspace actions' });
  expect(within(menu).getByRole('button', { name: 'Collapse navigation' })).toBe(collapse);
  expect(collapse.closest('header')).toBeNull();
  expect(collapse.previousElementSibling).toHaveAccessibleName('Settings');
  expect(collapse).toHaveAttribute('aria-controls', 'app-sidebar');
  fireEvent.click(collapse);
  expect(screen.getByRole('button', { name: 'Library' })).toHaveAttribute('title', 'Library');
  expect(screen.getByRole('button', { name: 'Expand navigation' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const expand = screen.getByRole('button', { name: 'Expand navigation' });
  expect(within(menu).getByRole('button', { name: 'Expand navigation' })).toBe(expand);
  expect(expand.closest('header')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeVisible();
  fireEvent.click(expand);
  expect(screen.getByRole('button', { name: 'Collapse navigation' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

it('keeps a selected-folder draft mounted while Activity is open and allows normal sidebar navigation', async () => {
  vi.mocked(pickDirectory).mockResolvedValue({
    id: 'draft-folder',
    displayPath: '/generated/draft',
    identityAvailable: true,
  });
  render(<App />);
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a folder' }));
  const input = await screen.findByRole('textbox', { name: 'Library name' });
  fireEvent.change(input, { target: { value: 'Unsaved family draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
  expect(screen.getByRole('heading', { name: 'Activity' })).toBeVisible();
  expect(input).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close activity' }));
  expect(screen.getByRole('textbox', { name: 'Library name' })).toBe(input);
  expect(input).toHaveValue('Unsaved family draft');
  expect(library).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByRole('heading', { name: 'Settings' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Activity' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Activity' })).not.toHaveAttribute('aria-current');
});

it('suppresses native context menus throughout the sidebar', async () => {
  render(<App />);
  await ready();
  expect(fireEvent.contextMenu(screen.getByRole('button', { name: 'Settings' }))).toBe(false);
  expect(fireEvent.contextMenu(screen.getByLabelText('Application version'))).toBe(false);
});

it('opens People without starting a scan', async () => {
  registerLibraryForNavigation();
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'People' }));
  expect(screen.getByRole('heading', { name: 'People' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeEnabled();
});

it('counts a queued face scan separately and cancels only that scan from Activity', async () => {
  registerLibraryForNavigation([
    {
      id: 'file-scan',
      rootId: 'generated',
      state: 'running',
      discovered: 2,
      indexed: 1,
      skipped: 0,
      errors: 0,
      message: 'Scanning',
      startedAt: new Date().toISOString(),
    },
  ]);
  vi.mocked(library).mockResolvedValue({ kind: 'people_scan_slot', data: null });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'People' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  expect(await screen.findByText('Face scan queued')).toBeVisible();
  const activity = screen.getByRole('button', { name: 'Activity' });
  expect(activity).toHaveAccessibleDescription('2 unfinished tasks');
  fireEvent.click(activity);
  const panel = within(screen.getByRole('dialog', { name: 'Activity' }));
  const face = within(panel.getByRole('region', { name: 'Face scan for Generated' }));
  expect(face.getByText('Waiting for its turn in Activity.')).toBeVisible();
  fireEvent.click(face.getByRole('button', { name: 'Details' }));
  fireEvent.click(face.getByRole('button', { name: 'Cancel face scan' }));
  expect(await panel.findByText('Face scan cancelled')).toBeVisible();
  expect(panel.getByText('In progress (1)')).toBeVisible();
  expect(activity).toHaveAccessibleDescription('1 unfinished task');
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeEnabled();
  expect(
    vi.mocked(library).mock.calls.every(([request]) => request.kind === 'begin_people_scan'),
  ).toBe(true);
});

it('stops a running matcher and releases its slot when cancelled from Activity', async ({
  onTestFinished,
}) => {
  registerLibraryForNavigation();
  vi.mocked(library).mockResolvedValueOnce({ kind: 'people_scan_slot', data: 'held-slot' });
  const terminate = vi.fn();
  const posted = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate;
      postMessage = posted;
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'People' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  await waitFor(() => expect(posted).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
  const activity = screen.getByRole('button', { name: 'Activity' });
  fireEvent.click(activity);
  const panel = within(screen.getByRole('dialog', { name: 'Activity' }));
  fireEvent.click(panel.getByRole('button', { name: 'Details' }));
  fireEvent.click(panel.getByRole('button', { name: 'Cancel face scan' }));
  expect(await panel.findByText('Face scan cancelled')).toBeVisible();
  expect(terminate).toHaveBeenCalledOnce();
  expect(library).toHaveBeenLastCalledWith({ kind: 'end_people_scan', id: 'held-slot' });
  expect(activity).toHaveAccessibleDescription('0 unfinished tasks');
});

it('keeps a failed face scan visible in Activity without counting it as unfinished', async () => {
  registerLibraryForNavigation();
  vi.mocked(library).mockRejectedValueOnce(new Error('Face scan unavailable'));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'People' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  await screen.findByText(/Face scan unavailable/);
  const activity = screen.getByRole('button', { name: 'Activity' });
  expect(activity).toHaveAccessibleDescription('0 unfinished tasks');
  fireEvent.click(activity);
  const panel = within(screen.getByRole('dialog', { name: 'Activity' }));
  expect(panel.getByText('Face scan failed')).toBeVisible();
  expect(panel.getByRole('alert')).toHaveTextContent('Face scan unavailable');
});

it('keeps one People scan and its review draft through Photos navigation', async ({
  onTestFinished,
}) => {
  registerLibraryForNavigation();
  vi.mocked(library).mockResolvedValueOnce({ kind: 'people_scan_slot', data: 'fixture-slot' });
  const status = await libraryData({ kind: 'status' }, 'status');
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'status') return status;
    if (request.kind === 'query')
      return {
        assets: [fixtureAsset('a'), fixtureAsset('b')],
        total: 2,
        nextCursor: null,
        revision: '1',
      };
    if (request.kind === 'thumbnails')
      return [{ ...request.keys[0]!, state: 'ready', error: null }];
    if (request.kind === 'viewer_action') return request.key.assetId;
    throw new Error('Unexpected request');
  });
  const terminate = vi.fn();
  const posted = vi.fn();
  let respond: (data: unknown) => void;
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: { data: unknown }) => void;
      terminate = terminate;
      postMessage(data: unknown) {
        posted(data);
        respond = (data) => this.onmessage?.({ data });
      }
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  render(<App />);
  const people = await screen.findByRole('button', { name: 'People' });
  const photos = screen.getByRole('button', { name: 'Photos' });
  fireEvent.click(people);
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  fireEvent.click(photos);
  expect(screen.queryByRole('progressbar', { name: 'Face scan progress' })).toBeNull();
  expect(terminate).not.toHaveBeenCalled();
  await waitFor(() => expect(posted).toHaveBeenCalledWith(null));
  const activity = screen.getByRole('button', { name: 'Activity' });
  expect(activity).toHaveAccessibleDescription('1 unfinished task');
  fireEvent.click(activity);
  const panel = within(screen.getByRole('dialog', { name: 'Activity' }));
  expect(panel.getByText('Scanning for faces')).toBeVisible();
  const track = panel.getByRole('progressbar', { name: 'Face scan progress' });
  expect(track).not.toHaveAttribute('aria-valuenow');
  const match = {
    faces: [
      {
        group: 0,
        region: { left: 0, top: 0, width: 0.4, height: 0.4 },
        portrait: 'data:image/jpeg;base64,AA==',
      },
    ],
    omitted: 0,
  };
  await act(async () => respond('ready'));
  await act(async () => respond(match));
  expect(track).toHaveAttribute('aria-valuenow', '50');
  expect(panel.getByText(/1 of 2 library items checked/)).toBeVisible();
  fireEvent.click(panel.getByRole('button', { name: 'Close activity' }));
  fireEvent.click(people);
  expect(screen.getByRole('progressbar', { name: 'Face scan progress' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Person 1 1 photo' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Person’s name' }), {
    target: { value: 'Sam' },
  });
  fireEvent.click(photos);
  expect(screen.queryByRole('textbox', { name: 'Person’s name' })).toBeNull();
  await act(async () => respond(match));
  expect(terminate).toHaveBeenCalledOnce();
  expect(activity).toHaveAccessibleDescription('0 unfinished tasks');
  fireEvent.click(activity);
  expect(screen.getByText('Face scan completed')).toBeVisible();
  expect(screen.getByText('Today')).toBeVisible();
  expect(screen.queryByText(/In progress/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close activity' }));
  fireEvent.click(people);
  expect(screen.getByRole('textbox', { name: 'Person’s name' })).toHaveValue('Sam');
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Back to people' }));
  expect(screen.getByRole('button', { name: 'Person 1 2 photos' })).toBeVisible();
  expect(posted.mock.calls).toEqual([[null], ['a'], ['b']]);
});

it('applies the map query only through Show in photos and drops it on ordinary Photos navigation', async () => {
  registerLibraryForNavigation();
  render(<App />);
  const photos = await screen.findByRole('button', { name: 'Photos' });
  fireEvent.click(screen.getByRole('button', { name: 'Map' }));
  fireEvent.click(photos);
  expect(screen.getByLabelText('Photo query')).toHaveTextContent('All photos');
  fireEvent.click(screen.getByRole('button', { name: 'Map' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show in photos' }));
  expect(screen.getByLabelText('Photo query')).toHaveTextContent('Map area');
  fireEvent.click(screen.getByRole('button', { name: 'Return to map' }));
  fireEvent.click(photos);
  expect(screen.getByLabelText('Photo query')).toHaveTextContent('All photos');
  fireEvent.click(screen.getByRole('button', { name: 'Map' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show in photos' }));
  expect(screen.getByLabelText('Photo query')).toHaveTextContent('Map area');
  fireEvent.click(photos);
  expect(screen.getByLabelText('Photo query')).toHaveTextContent('All photos');
});

function registerLibraryForNavigation(jobs: ScanJob[] = [], active = false, fileCount = 1) {
  vi.mocked(libraryData).mockResolvedValue({
    roots: [
      {
        id: 'generated',
        label: 'Generated',
        displayPath: '/generated',
        mode: 'referenced',
        isBase: true,
        availability: 'online',
        filter: fixturePreferences().scanFilter,
        lastScan: null,
        fileCount,
      },
    ],
    jobs,
    backupActive: false,
    folderSyncActive: active,
    revision: '1',
    previewGeneration: '0',
    metadataAvailable: true,
    previewAvailable: true,
  });
}

it('adds an existing library from first run without scanning or creating a new one', async () => {
  vi.mocked(getStatus).mockResolvedValue({ ...(await getStatus()), librarySetupRequired: true });
  render(<App />);
  const add = await screen.findByRole('button', { name: 'Import existing library' });
  fireEvent.click(add);
  await waitFor(() => expect(add).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Choose an empty folder' })).toBeVisible();
  registerLibraryForNavigation();
  vi.mocked(importLibrary).mockResolvedValueOnce('generated');
  fireEvent.click(add);
  expect(await screen.findByText(/Library added\. Use Scan settings/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Import photo folder' })).toBeEnabled();
  expect(screen.getByRole('heading', { name: 'Library locations' })).toBeVisible();
  expect(createLibrary).not.toHaveBeenCalled();
  expect(library).not.toHaveBeenCalled();
  expect(pickDirectory).not.toHaveBeenCalled();
});

it('keeps the active list intact if an existing library cannot be imported', async () => {
  registerLibraryForNavigation();
  vi.mocked(importLibrary).mockRejectedValueOnce(new Error('Already registered.'));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Import existing library' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Already registered.');
  expect(screen.getByRole('button', { name: 'Remove library Generated' })).toBeVisible();
  expect(library).not.toHaveBeenCalled();
});

it.each(['map', 'album'] as const)(
  'opens whole-library rules independently of the active %s query',
  async (scope) => {
    registerLibraryForNavigation();
    render(<App />);
    await screen.findByRole('button', { name: 'Photos' });
    if (scope === 'map') {
      fireEvent.click(screen.getByRole('button', { name: 'Map' }));
      fireEvent.click(screen.getByRole('button', { name: 'Show in photos' }));
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Albums / Tags' }));
      fireEvent.click(screen.getByRole('button', { name: 'Open generated album' }));
    }
    expect(screen.getByLabelText('Photo query')).toHaveTextContent(
      scope === 'map' ? 'Map area' : 'Album photos',
    );
    expect(screen.queryByRole('button', { name: 'Structure Formatter' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Structure Formatter' }));
    expect(screen.getByRole('heading', { name: 'Structure Formatter' })).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Year → Month' })).toBeChecked();
    expect(screen.getByRole('radiogroup', { name: 'Filename format' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Path template' })).toBeVisible();
    expect(screen.queryByLabelText('Photo query')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose photos' })).not.toBeInTheDocument();
    expect(libraryData).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'organization_library_start' }),
      expect.anything(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    expect(screen.getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-current', 'page');
  },
);

it('opens separate backup, sync and device utilities', async () => {
  registerLibraryForNavigation([]);
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Folder Sync' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Devices' }));
  expect(await screen.findByText('Add a hostname for mobile backup')).toBeVisible();
  expect(screen.queryByText('Desktop sharing')).toBeNull();
  expect(screen.queryByText('Hostname provider')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add hostname' }));
  expect(screen.getByRole('heading', { name: 'Hostname' })).toHaveFocus();
  expect(screen.getByText('Desktop sharing')).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Backup' }));
  expect(await screen.findByRole('tab', { name: 'Overview', selected: true })).toBeVisible();
});

it('reviews mobile DNS and a folder layout before handing off to backup setup', async () => {
  vi.mocked(pickDirectory).mockResolvedValue(selectedDirectory());
  vi.mocked(checkMobileHost).mockResolvedValue(true);
  vi.mocked(openImportLink).mockResolvedValue(true);
  await startCreation();
  expect(pickDirectory).toHaveBeenCalledWith(true);
  expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Create library' })).toBeDisabled();
  fireEvent.submit(document.querySelector('.root-setup')!);
  expect(createLibrary).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText('Year → Month → Day'));
  await waitFor(() =>
    expect(screen.getByRole('radio', { name: 'Year → Month → Day' })).toBeChecked(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('heading', { name: 'Choose services' })).toHaveFocus();
  for (const name of ['Face recognition', 'Duplicates', 'Backup', 'Mobile sync'])
    expect(screen.getByRole('switch', { name })).not.toBeChecked();
  fireEvent.click(screen.getByRole('switch', { name: 'Mobile sync' }));
  fireEvent.click(screen.getByRole('switch', { name: 'Backup' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  const host = await screen.findByRole('textbox', { name: 'Hostname' });
  fireEvent.change(host, { target: { value: 'https://bad.duckdns.org/?token=secret' } });
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(checkMobileHost).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Open DuckDNS' }));
  expect(openImportLink).toHaveBeenCalledWith('https://www.duckdns.org/');
  await waitFor(() => expect(host).toBeEnabled());
  fireEvent.change(host, { target: { value: 'family.duckdns.org' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check DNS' }));
  expect(await screen.findByText(/DNS returned one private/)).toBeVisible();
  expect(checkMobileHost).toHaveBeenCalledWith('family.duckdns.org');
  expect(screen.getByRole('radio', { name: 'HTTPS (443)' })).toBeChecked();
  fireEvent.change(screen.getByRole('textbox', { name: 'Local proxy port' }), {
    target: { value: '8132' },
  });
  fireEvent.click(screen.getByText('No-IP'));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'No-IP' })).toBeChecked());
  expect(host).toHaveValue('family.duckdns.org');
  expect(screen.queryByText(/DNS returned one private/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Custom'));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Custom' })).toBeChecked());
  expect(host).toHaveValue('family.duckdns.org');
  fireEvent.click(screen.getByText('DuckDNS'));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'DuckDNS' })).toBeChecked());
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('https://family.duckdns.org')).toBeVisible();
  expect(screen.getByText('Local proxy target · http://127.0.0.1:8132')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Review your library' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('family.duckdns.org');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('radio', { name: 'When I reopen' })).toBeChecked();
  expect(library).not.toHaveBeenCalled();
  expect(localStorage.getItem('stillharbour.setup.v1.fixture')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Create library' }));
  expect(await screen.findByText('Library created')).toBeVisible();
  expect(createLibrary).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'create_library',
      selection_id: 'generated',
      layout: expect.stringContaining('capture:%d'),
    }),
  );
  expect(library).not.toHaveBeenCalled();
  registerLibraryForNavigation();
  render(<App />);
  expect(await screen.findByRole('tab', { name: 'Backups', selected: true })).toBeVisible();
  expect(localStorage.getItem('stillharbour.setup.v1.fixture')).toContain('capture:%d');
  fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
  expect(screen.getByRole('region', { name: 'Mobile sync setup' })).toBeVisible();
  expect(screen.getByRole('region', { name: 'Backup setup' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Open Devices' }));
  expect(screen.getByText('Saved address: https://family.duckdns.org')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit hostname' }));
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('family.duckdns.org');
  expect(screen.getByRole('textbox', { name: 'Local proxy port' })).toHaveValue('8132');
  fireEvent.click(screen.getByRole('button', { name: 'Forget address' }));
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('');
  expect(readSetup('fixture').pending).toEqual(['backup', 'mobile']);
  fireEvent.click(screen.getByRole('button', { name: 'Activity' }));
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Mobile sync setup' })).getByRole('button', {
      name: 'Dismiss reminder',
    }),
  );
  expect(readSetup('fixture').pending).toEqual(['backup']);
  fireEvent.click(screen.getByRole('button', { name: 'Open Backups' }));
  expect(await screen.findByRole('tab', { name: 'Backups', selected: true })).toBeVisible();
});

it('queues opt-in scans only for the new catalog and lets users cancel before import', async () => {
  vi.mocked(pickDirectory).mockResolvedValue(selectedDirectory());
  await startCreation();
  fireEvent.click(screen.getByText('Year'));
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled());
  next();
  for (const name of ['Face recognition', 'Duplicates'])
    fireEvent.click(screen.getByRole('switch', { name }));
  next();
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('');
  next();
  expect(localStorage.getItem('stillharbour.setup.v1.fixture')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Create library' }));
  await screen.findByText('Library created');
  expect(readSetup('fixture').pending).toEqual(['faces', 'duplicates']);
  expect(readSetup('other').pending).toEqual([]);
  registerLibraryForNavigation([], false, 0);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Activity' }));
  expect(screen.getByText('Library setup (2)')).toBeVisible();
  fireEvent.click(
    within(screen.getByRole('region', { name: 'Face recognition' })).getByRole('button', {
      name: 'Cancel scan',
    }),
  );
  expect(readSetup('fixture').pending).toEqual(['duplicates']);
  expect(library).not.toHaveBeenCalled();
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'inspection_start' }),
    'inspection_job',
  );
});

it('hands an indexed library to the exact duplicate scanner once across restarts', async () => {
  saveSetup('fixture', { ...readSetup('fixture'), pending: ['duplicates'] });
  registerLibraryForNavigation();
  const view = render(<App />);
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      {
        kind: 'inspection_start',
        input: {
          rootIds: ['generated'],
          scope: 'indexed_media_companions',
          task: { kind: 'duplicates', options: expect.objectContaining({ mode: 'exact_content' }) },
        },
      },
      'inspection_job',
    ),
  );
  expect(readSetup('fixture').pending).toEqual([]);
  view.unmount();
  render(<App />);
  await screen.findByRole('button', { name: 'Devices' });
  expect(
    vi.mocked(libraryData).mock.calls.filter(([r]) => r.kind === 'inspection_start'),
  ).toHaveLength(1);
});

it('clears the DNS result when forgetting a saved device address', async () => {
  registerLibraryForNavigation();
  vi.mocked(checkMobileHost).mockResolvedValueOnce(true);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Devices' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add hostname' }));
  const forget = screen.getByRole('button', { name: 'Forget address' });
  expect(forget).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Hostname' }), {
    target: { value: 'family.duckdns.org' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check DNS' }));
  expect(await screen.findByText(/DNS returned one private/)).toBeVisible();
  fireEvent.click(forget);
  expect(screen.queryByText(/DNS returned one private/)).not.toBeInTheDocument();
  expect(forget).toBeDisabled();
  expect(screen.getByText(/Address removed/)).toBeVisible();
});

it('shows native utility activity independently from saved configuration', async () => {
  registerLibraryForNavigation([], true);
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Folder Sync' })).toHaveAttribute(
    'aria-description',
    'Active',
  );
  for (const name of ['Backup', 'Devices'])
    expect(screen.getByRole('button', { name })).toHaveAttribute('aria-description', 'Inactive');
  expect(document.querySelectorAll('[data-activity]')).toHaveLength(3);
});

it('lets first-run users skip mobile and backup without contacting providers', async () => {
  vi.mocked(checkMobileHost).mockClear();
  vi.mocked(openImportLink).mockClear();
  vi.mocked(pickDirectory).mockResolvedValue(selectedDirectory());
  await startCreation();
  fireEvent.click(screen.getByText('Year'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create library' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Create library' }));
  expect(await screen.findByText('Library created')).toBeVisible();
  expect(createLibrary).toHaveBeenCalledTimes(1);
  expect(readSetup('fixture').pending).toEqual([]);
  expect(vi.mocked(createLibrary).mock.calls[0]?.[0]).not.toHaveProperty('mode');
  expect(checkMobileHost).not.toHaveBeenCalled();
  expect(openImportLink).not.toHaveBeenCalled();
});

it('retains the setup draft when the folder becomes occupied before confirmation', async () => {
  vi.mocked(pickDirectory).mockResolvedValue(selectedDirectory());
  vi.mocked(createLibrary).mockRejectedValueOnce(new Error('Use Import for existing photos.'));
  await startCreation();
  fireEvent.click(screen.getByText('Year'));
  const create = screen.getByRole('button', { name: 'Create library' });
  await waitFor(() => expect(create).toBeEnabled());
  fireEvent.click(create);
  expect(await screen.findByText('Use Import for existing photos.')).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Year' })).toBeChecked();
  expect(screen.queryByText('Library created')).not.toBeInTheDocument();
  expect(localStorage.getItem('stillharbour.setup.v1.fixture')).toBeNull();
  expect(library).not.toHaveBeenCalled();
});

it('guides No-IP setup without sending credentials or implying an active connection', async () => {
  vi.mocked(openImportLink).mockResolvedValue(true);
  vi.mocked(checkMobileHost).mockResolvedValue(false);
  registerLibraryForNavigation();
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Devices' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add hostname' }));
  fireEvent.click(screen.getByText('No-IP'));
  fireEvent.click(await screen.findByRole('button', { name: 'Open No-IP' }));
  expect(openImportLink).toHaveBeenCalledWith('https://www.noip.com/');
  const host = screen.getByRole('textbox', { name: 'Hostname' });
  await waitFor(() => expect(host).toBeEnabled());
  fireEvent.change(host, { target: { value: 'family.ddns.net' } });
  fireEvent.click(screen.getByText('Custom port'));
  const port = await screen.findByRole('textbox', { name: 'Port' });
  fireEvent.change(port, { target: { value: '65536' } });
  expect(screen.getByRole('button', { name: 'Save address' })).toBeDisabled();
  fireEvent.change(port, { target: { value: '8443' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check DNS' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('private IPv4 address');
  fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
  expect(screen.getByRole('button', { name: 'Devices' })).toHaveAttribute(
    'aria-description',
    'Inactive',
  );
  expect(screen.getByText(/Mobile sync is off/)).toBeVisible();
  fireEvent.click(screen.getByText('Custom'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Open No-IP' })).toBeNull());
  expect(host).toHaveValue('family.ddns.net');
  expect(port).toHaveValue('8443');
  fireEvent.click(screen.getByText('DuckDNS'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save address' })).toBeDisabled());
  expect(host).toHaveValue('family.ddns.net');
  fireEvent.click(screen.getByText('No-IP'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save address' })).toBeEnabled());
  fireEvent.click(screen.getByText('HTTP (80)'));
  expect(await screen.findByText('http://family.ddns.net')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
  fireEvent.click(screen.getByRole('button', { name: 'Devices' }));
  expect(await screen.findByText('Saved address: http://family.ddns.net')).toBeVisible();
  expect(screen.getByText(/Mobile backup requires HTTPS/)).toBeVisible();
});

it('blocks navigation away from an unfinished structure change until discarded', async () => {
  registerLibraryForNavigation();
  render(<App />);
  await screen.findByRole('button', { name: 'Photos' });
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Structure Formatter' }));
  const photos = screen.getByRole('button', { name: 'Photos' });
  fireEvent.change(screen.getByLabelText('Path template'), {
    target: { value: '{event}/{original_stem}.{ext}' },
  });
  expect(document.querySelector('#app-sidebar')).toHaveAttribute('inert');
  fireEvent.click(photos);
  expect(screen.getByRole('heading', { name: 'Structure Formatter' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  expect(document.querySelector('#app-sidebar')).not.toHaveAttribute('inert');
  fireEvent.click(photos);
  expect(screen.getByLabelText('Photo query')).toBeVisible();
});
