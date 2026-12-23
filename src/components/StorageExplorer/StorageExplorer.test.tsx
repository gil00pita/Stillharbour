import { createRef } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '../../test/render';
import { StorageExplorer } from '@/components/StorageExplorer';
import { storageFile, storageFiles, storageRoot, storageSummary } from './fixtures';
import { libraryData } from '../../ipc';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { ageOf, driveSegments, emptyFilters, matches, storageBreakdown } from './model';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'detail')
        return {
          asset: { ...fixtureAsset('asset'), camera: 'Canon EOS R5' },
          root: storageRoot,
          rawMetadata: null,
          companions: [],
        };
      if (request.kind === 'inspection_findings')
        return { jobId: 'job', rows: [storageFile('more')], next: null };
      throw new Error('Unexpected request');
    });
});
const volume = {
  id: 'volume',
  rootIds: ['root'],
  totalBytes: '20000000000',
  availableBytes: '5000000000',
  observedAt: '2026-11-05',
  coverage: 'Generated observation',
  fileTypes: [
    { category: 'Videos', files: 1, logicalBytes: '9600000000', allocatedBytes: '8000000000' },
    { category: 'Documents', files: 2, logicalBytes: '1000000', allocatedBytes: '1000000' },
  ],
};
function setup(next: string | null = null, multiple = false) {
  const headerRef = createRef<HTMLDivElement>();
  return render(
    <>
      <div ref={headerRef} />
      <StorageExplorer
        headerRef={headerRef}
        jobId="job"
        summary={storageSummary}
        roots={[storageRoot, { ...storageRoot, id: 'second', label: 'Second library' }]}
        volumes={
          multiple
            ? [
                volume,
                {
                  ...volume,
                  id: 'external',
                  rootIds: ['second'],
                  totalBytes: '10000000000',
                  fileTypes: [],
                },
              ]
            : [volume]
        }
        firstPage={{ jobId: 'job', rows: storageFiles, next }}
      />
    </>,
  );
}
it('matches a prefixed Windows file to its plain root and formats every storage view', async () => {
  const path = 'E:\\2011\\Trips\\Beach.jpg';
  const photo = storageFile('photo', { name: 'Beach.jpg', displayPath: '\\\\?\\' + path });
  const { container } = render(
    <StorageExplorer
      headerRef={createRef<HTMLDivElement>()}
      jobId="job"
      summary={storageSummary}
      roots={[{ ...storageRoot, displayPath: 'E:\\2011' }]}
      volumes={[volume]}
      firstPage={{ jobId: 'job', rows: [photo], next: null }}
    />,
  );
  const tile = container.querySelector('.storage-tile')!;
  expect(tile.getAttribute('title')).toContain(path);
  expect(tile.getAttribute('aria-label')).not.toContain('\\\\?\\');
  fireEvent.doubleClick(screen.getByRole('button', { name: /^Generated library: / }));
  expect(screen.getByRole('button', { name: /^Trips: / })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  fireEvent.click(screen.getByRole('button', { name: 'Beach.jpg' }));
  expect(screen.getByLabelText('File inspector')).toHaveTextContent(path);
  expect(container).not.toHaveTextContent('\\\\?\\');
  expect(photo.displayPath).toBe('\\\\?\\' + path);
});

it('keeps physical drive totals stable through category filters and uses only the requested colour modes', async () => {
  setup();
  const overview = screen.getByRole('region', { name: 'Storage overview' });
  expect(screen.queryByText(/Area represents logical size/)).toBeNull();
  expect(screen.queryByText('Complete retained folder totals')).toBeNull();
  expect(overview.querySelector('details')).toBeNull();
  expect(screen.queryByText(/How storage is counted|loaded of|Camera uses current/)).toBeNull();
  expect(overview.nextElementSibling).toHaveClass('storage-toolbar');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('searchbox', { name: 'Search storage' })).toBeVisible();
  expect(overview).toHaveTextContent('15 GB of 20 GB used');
  const bar = within(overview).getByRole('group', { name: 'Drive capacity by file type' });
  expect(overview.querySelectorAll('.storage-bar')).toHaveLength(1);
  expect(bar.children).toHaveLength(4);
  expect(within(bar).getByRole('button', { name: /^Videos: 8 GB, 40%/ })).toHaveStyle({
    width: '40%',
  });
  expect(within(bar).getByTitle(/Available · 5 GB/)).toHaveStyle({ width: '25%' });
  expect(within(bar).getByTitle(/Other used space · 7 GB/)).toHaveStyle({ width: '34.995%' });
  expect(
    [...screen.getByLabelText('Colour mode').querySelectorAll('option')].map(
      (option) => option.textContent,
    ),
  ).toEqual(['File type', 'Age', 'Camera']);
  fireEvent.click(within(overview).getByRole('button', { name: /^Videos: / }));
  expect(screen.getByText('1 file · 9.6 GB')).toBeVisible();
  expect(overview).toHaveTextContent('15 GB of 20 GB used');
  expect(within(overview).getByRole('button', { name: /^Videos: / })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const legend = within(overview).getByRole('group', { name: 'File-type legend' });
  fireEvent.click(within(legend).getByRole('button', { name: /Videos/ }));
  expect(screen.getByText('3 files · 9.6 GB')).toBeVisible();
  await screen.findByRole('searchbox');
});
it('shows one selectable drive and follows the open folder without combining capacities', async () => {
  setup(null, true);
  const picker = screen.getByRole('combobox', { name: 'Drive by library' });
  fireEvent.change(picker, { target: { value: 'external' } });
  const overview = screen.getByRole('region', { name: 'Storage overview' });
  expect(overview.querySelectorAll('.storage-bar')).toHaveLength(1);
  expect(overview).toHaveTextContent('5 GB of 10 GB used');
  expect(within(overview).queryByText('Videos')).not.toBeInTheDocument();
  fireEvent.doubleClick(screen.getByRole('button', { name: /^Generated library: / }));
  expect(overview).toHaveTextContent('15 GB of 20 GB used');
  expect(picker).not.toBeInTheDocument();
  await screen.findByRole('searchbox');
});
it('does not assign logical or conflicting sizes to physical space in older reports', () => {
  const { fileTypes, ...legacy } = volume;
  const loaded = storageBreakdown(legacy, [
    storageFile('one', { reportedAllocatedBytes: '4096' }),
    storageFile('two', { rootId: 'second', reportedAllocatedBytes: '4096' }),
    storageFile('large', { name: 'file.mov' }),
  ]);
  expect(loaded.drive?.other).toBe('14999995904');
  expect(loaded.segments.map((item) => item.bytes)).toEqual([null, '4096']);
  const conflict = storageBreakdown({ ...volume, availableBytes: '19000000000' }, []);
  expect(conflict.overcount).toBe(true);
  expect(conflict.drive?.other).toBe('1000000000');
  expect(conflict.segments.every((segment) => segment.bytes === null)).toBe(true);
  const unknown = storageBreakdown({ ...legacy, fileTypes, totalBytes: null }, []);
  expect(unknown.drive).toBeNull();
  expect(unknown.total).toBe('9601000000');
});
it('changes tile colours without moving rectangles and drills with keyboard-operable explicit controls', async () => {
  const { container } = setup();
  const geometry = () =>
    [...container.querySelectorAll<HTMLElement>('.storage-tile')].map((tile) => [
      tile.style.left,
      tile.style.top,
      tile.style.width,
      tile.style.height,
    ]);
  const before = geometry();
  const color = container.querySelector<HTMLElement>('.storage-tile')!.style.background;
  fireEvent.change(screen.getByLabelText('Colour mode'), { target: { value: 'Age' } });
  expect(geometry()).toEqual(before);
  expect(container.querySelector<HTMLElement>('.storage-tile')!.style.background).not.toBe(color);
  fireEvent.click(screen.getByRole('button', { name: /^Generated library: / }));
  fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
  expect(screen.getByRole('button', { name: 'Parent folder' })).toBeEnabled();
  expect(screen.getByRole('button', { name: /^Trips: / })).toBeVisible();
  fireEvent.doubleClick(screen.getByRole('button', { name: /^Trips: / }));
  expect(screen.getByRole('navigation', { name: 'Storage folders' })).toHaveTextContent('Trips');
  fireEvent.click(screen.getByRole('button', { name: 'Parent folder' }));
  expect(screen.getByRole('button', { name: /^Trips: / })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Parent folder' }));
  expect(screen.queryByRole('navigation', { name: 'Storage folders' })).toBeNull();
  expect(screen.getByRole('button', { name: /^Generated library: / })).toBeVisible();
  await screen.findByRole('searchbox');
});
it('keeps empty files accessible, respects protection, and makes review exclusion a simulation', async () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  const list = screen.getByRole('region', { name: 'Inspected files' });
  expect(list).toHaveTextContent('0 B');
  fireEvent.click(within(list).getByRole('button', { name: 'Holiday.mov' }));
  const inspector = screen.getByLabelText('File inspector');
  expect(inspector.querySelector('.storage-file-icon svg.lucide-file-video-camera')).toBeVisible();
  expect(inspector.querySelector('time')).toHaveAttribute('datetime', '2020-01-01T00:00:00Z');
  fireEvent.click(within(list).getByRole('button', { name: 'empty.txt' }));
  expect(inspector.querySelector('.storage-file-icon svg.lucide-file-text')).toBeVisible();
  expect(inspector).toHaveTextContent('Unknown date');
  expect(screen.getByRole('button', { name: 'Add to review tray' })).toBeDisabled();
  fireEvent.click(within(list).getByRole('button', { name: 'notes.txt' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to review tray' }));
  fireEvent.click(screen.getByRole('button', { name: 'Preview without these files' }));
  expect(screen.getByRole('status')).toHaveTextContent('not guaranteed reclaimed disk space');
  expect(within(list).queryByRole('button', { name: 'notes.txt' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Storage overview' })).toHaveTextContent(
    '15 GB of 20 GB used',
  );
  fireEvent.click(screen.getByRole('button', { name: 'End simulation' }));
  expect(within(list).getByRole('button', { name: 'notes.txt' })).toBeVisible();
  await screen.findByRole('searchbox');
});
it('combines title bar search with radio card filters and clears empty results', async () => {
  setup();
  const search = screen.getByRole('searchbox', { name: 'Search storage' });
  const trigger = screen.getByRole('button', { name: 'Filter' });
  const resultCount = screen.getByText('3 files · 9.6 GB');
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'Filters' });
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
  for (const label of ['File type', 'Camera', 'Age · last modified', 'Minimum size']) {
    expect(within(dialog).getByRole('radiogroup', { name: label })).toBeVisible();
  }
  expect(within(dialog).getByRole('radio', { name: 'All file types' })).toBeChecked();
  for (const label of [/Canon EOS R5/, 'Videos', 'Over 3 years', '1 GB']) {
    const radio = await within(dialog).findByRole('radio', { name: label });
    fireEvent.click(radio);
    await waitFor(() => expect(radio).toBeChecked());
  }
  expect(resultCount).toHaveTextContent('3 files · 9.6 GB');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Apply filters' }));
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAccessibleName('Filter (4 active)');
  expect(screen.getByText('1 file · 9.6 GB')).toBeVisible();
  fireEvent.change(search, { target: { value: 'Trips' } });
  expect(screen.getByText('1 file · 9.6 GB')).toBeVisible();
  fireEvent.change(search, { target: { value: 'absent' } });
  expect(screen.getByRole('status')).toHaveTextContent('No files match');
  fireEvent.click(screen.getByRole('button', { name: 'Clear storage filters' }));
  expect(screen.getByText('3 files · 9.6 GB')).toBeVisible();
  expect(search).toHaveValue('');
});
it('discards draft and reset on cancel and applies reset only on confirmation', async () => {
  setup();
  const trigger = await screen.findByRole('button', { name: 'Filter' });
  fireEvent.click(screen.getByRole('button', { name: /^Videos: / }));
  fireEvent.click(trigger);
  expect(screen.getByRole('radio', { name: 'Videos' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('radio', { name: 'All file types' })).toBeChecked();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(trigger).toHaveAccessibleName('Filter (1 active)');
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('radio', { name: 'Documents' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
  fireEvent.click(trigger);
  expect(screen.getByRole('radio', { name: 'Videos' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  expect(trigger).toHaveAccessibleName('Filter');
  expect(screen.getByText('3 files · 9.6 GB')).toBeVisible();
});
it('closes the filter on Escape from a child and restores trigger focus', async () => {
  setup();
  const trigger = await screen.findByRole('button', { name: 'Filter' });
  fireEvent.click(trigger);
  const close = screen.getByRole('button', { name: 'Close filters' });
  close.focus();
  fireEvent.keyDown(close, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});
it('discloses partial paging, loads more observations, and preserves failures as unknown cameras', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'detail') throw new Error('Root offline');
    if (request.kind === 'inspection_findings')
      return { jobId: 'job', rows: [storageFile('more')], next: null };
    throw new Error('Unexpected');
  });
  setup('cursor');
  expect(screen.getByText(/Filters cover loaded/)).toBeVisible();
  const bar = screen.getByRole('group', { name: 'Drive capacity by file type' });
  const before = bar.innerHTML;
  await screen.findByRole('button', { name: 'Retry camera metadata' });
  expect(screen.getByText(/Camera metadata unavailable for 1 file\./)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Load more file observations' }));
  await waitFor(() => expect(screen.getByText('4 files · 9.6 GB')).toBeVisible());
  expect(screen.queryByText(/Filters cover loaded/)).toBeNull();
  expect(bar.innerHTML).toBe(before);
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  expect(screen.getByRole('radio', { name: /Unknown camera/ })).toHaveAccessibleDescription(
    '1 file · 9.6 GB',
  );
  expect(screen.getByRole('radiogroup', { name: 'Camera' })).not.toHaveTextContent('Canon');
});
it('never invents free space from a capacity or a partial logical scan, and dates use the clock', () => {
  expect(driveSegments('1000', null)).toBeNull();
  expect(driveSegments(null, '500')).toBeNull();
  expect(driveSegments('1000', '1001')).toBeNull();
  expect(driveSegments('1000', '200')).toEqual({ capacity: '1000', used: '800', free: '200' });
  const now = Date.parse('2030-04-30T00:00:00Z');
  expect(ageOf(storageFile('recent', { filesystemModified: '2030-04-20T00:00:00Z' }), now)).toBe(
    'Last 30 days',
  );
  expect(ageOf(storageFile('future', { filesystemModified: '2031-01-01T00:00:00Z' }), now)).toBe(
    'Unknown date',
  );
  expect(matches(storageFile('Canon-file'), { ...emptyFilters, camera: 'Known camera' }, {})).toBe(
    false,
  );
});
