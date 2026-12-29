import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import {
  library,
  currentThumbnailGeneration,
  libraryData,
  nextThumbnailGeneration,
} from '../../ipc';
import { isTauri } from '@tauri-apps/api/core';
import { fixtureAsset, fixturePreferences } from '../../library/__tests__/fixtures';
import { People } from '@/components/People';
import { FaceGroups, faceRegion, savedPositions } from './face-groups';
import { readSavedPeople } from './scan';
import { faceScanProgress } from './face-scan-activity';
import type { CachedPersonPhoto } from '../../bindings';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
  library: vi.fn(async () => ({ kind: 'done' })),
}));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: vi.fn(() => false),
  convertFileSrc: () => 'thumbnail://cache/',
}));

const reviewed = (id: string, left = 0.2) => ({
  id,
  revision: 'fixture-revision',
  rotationVersion: 0,
  region: [left, 0.1, 0.3, 0.4],
});
const terminate = vi.fn();
const refresh = vi.fn(async () => {});
class WorkerFixture {
  onmessage?: (event: { data: unknown }) => void;
  terminate = terminate;
  postMessage(png: string | null) {
    const faces = (png === 'a' ? [0, 1] : [0]).map((group) => ({
      group,
      region: { left: group ? 0.6 : 0.2, top: 0.1, width: 0.3, height: 0.4 },
      portrait: 'data:image/jpeg;base64,AA==',
    }));
    queueMicrotask(() =>
      this.onmessage?.({ data: png && typeof png !== 'number' ? { faces, omitted: 0 } : 'ready' }),
    );
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(library).mockImplementation(async (request) =>
    request.kind === 'begin_people_scan'
      ? { kind: 'people_scan_slot', data: 'fixture-slot' }
      : { kind: 'done' },
  );
  vi.mocked(isTauri).mockReturnValue(false);
  vi.stubGlobal('Worker', WorkerFixture);
  vi.mocked(libraryData).mockImplementation(async (request) => {
    switch (request.kind) {
      case 'query':
        return {
          assets: request.cursor
            ? [fixtureAsset('b')]
            : [
                fixtureAsset('a'),
                { ...fixtureAsset('movie'), extension: 'mov', detectedFormat: null },
                { ...fixtureAsset('disguised'), detectedFormat: 'MP4' },
                fixtureAsset('offline'),
              ],
          total: 5,
          revision: '1',
          nextCursor: request.cursor ? null : 'next',
        };
      case 'thumbnails': {
        const key = request.keys[0]!;
        return [
          { ...key, state: key.assetId === 'offline' ? 'unavailable' : 'ready', error: null },
        ];
      }
      case 'detail':
        return {
          asset: { ...fixtureAsset(request.asset_id), tags: ['Family', 'Jo'] },
          root: {} as import('../../bindings').LibraryRoot,
          rawMetadata: null,
          companions: [],
        };
      case 'viewer_action':
        return request.key.assetId;
      case 'catalog_metadata':
        return { kind: 'tag_usage', data: [{ label: '李, Zoë', count: 3 }] };
      case 'tag_person':
      case 'merge_people':
      case 'edit_person':
        return request.photos.length;
      default:
        throw new Error('Unexpected request');
    }
  });
});
afterEach(() => vi.unstubAllGlobals());
function start() {
  const view = render(<People roots={[]} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  return view;
}

function holdLastPhoto() {
  let finish: () => void;
  vi.stubGlobal(
    'Worker',
    class extends WorkerFixture {
      postMessage(png: string | null) {
        if (png === 'b') finish = () => super.postMessage(png);
        else super.postMessage(png);
      }
    },
  );
  start();
  return () => act(async () => finish());
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const enterName = (value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Person’s name' }), { target: { value } });

it('starts the first-run scan in the background once eligible and retains results', async () => {
  const setupScan = { ready: false, take: vi.fn(() => true), onError: vi.fn() };
  const view = render(
    <People roots={[]} active={false} setupScan={setupScan} onRefresh={refresh} />,
  );
  expect(library).not.toHaveBeenCalled();
  view.rerender(
    <People
      roots={[]}
      active={false}
      setupScan={{ ...setupScan, ready: true }}
      onRefresh={refresh}
    />,
  );
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith(expect.objectContaining({ kind: 'end_people_scan' })),
  );
  expect(setupScan.take).toHaveBeenCalledTimes(1);
  expect(setupScan.onError).not.toHaveBeenCalled();
  expect(library).toHaveBeenCalledWith({ kind: 'begin_people_scan' });
  view.rerender(<People roots={[]} setupScan={setupScan} onRefresh={refresh} />);
  expect(screen.getByRole('button', { name: 'Clear results' })).toBeVisible();
});

it('queues a single face scan behind discovery and starts it even after navigation', async () => {
  vi.mocked(library).mockResolvedValueOnce({ kind: 'people_scan_slot', data: null });
  const worker = vi.spyOn(WorkerFixture.prototype, 'postMessage');
  const view = start();
  expect(await screen.findByText('Face scan queued')).toBeVisible();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(worker).not.toHaveBeenCalled();
  expect(libraryData).not.toHaveBeenCalled();
  expect(library).toHaveBeenCalledTimes(1);
  view.rerender(<People active={false} roots={[]} onRefresh={refresh} />);
  await waitFor(() => expect(terminate).toHaveBeenCalledOnce(), { timeout: 3000 });
  expect(library).toHaveBeenLastCalledWith({ kind: 'end_people_scan', id: 'fixture-slot' });
  view.rerender(<People roots={[]} onRefresh={refresh} />);
  expect(await screen.findByRole('button', { name: 'Person 1 2 photos' })).toBeVisible();
  worker.mockRestore();
});

it('cancels a queued resume without dropping the checkpoint or starting a worker', async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(libraryData).mockResolvedValueOnce({
    rootId: null,
    cursor: null,
    offset: 0,
    checked: 1,
    total: 5,
    scanned: 1,
    skipped: 0,
    omitted: 0,
    processed: ['a'],
    detections: [],
  });
  vi.mocked(library).mockResolvedValueOnce({ kind: 'people_scan_slot', data: null });
  const setupScan = { ready: true, take: vi.fn(() => true), onError: vi.fn() };
  render(<People roots={[]} onRefresh={refresh} setupScan={setupScan} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Resume scan' }));
  await screen.findByText('Face scan queued');
  expect(setupScan.take).not.toHaveBeenCalled();
  click('Cancel scan');
  expect(await screen.findByRole('button', { name: 'Resume scan' })).toBeEnabled();
  expect(library).toHaveBeenCalledTimes(1);
  expect(libraryData).toHaveBeenCalledTimes(1);
  expect(terminate).not.toHaveBeenCalled();
});

it('releases a late grant if the catalog closes before admission', async () => {
  let grant!: () => void;
  vi.mocked(library).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = () => resolve({ kind: 'people_scan_slot', data: 'late' });
      }),
  );
  const view = start();
  view.unmount();
  await act(async () => grant());
  expect(library).toHaveBeenLastCalledWith({ kind: 'end_people_scan', id: 'late' });
  expect(libraryData).not.toHaveBeenCalled();
  expect(terminate).not.toHaveBeenCalled();
});

it('joins the latest Photos preview queue when navigation supersedes an in-flight request', async () => {
  const first = currentThumbnailGeneration();
  vi.mocked(libraryData)
    .mockResolvedValueOnce({
      assets: [fixtureAsset('a')],
      total: 1,
      nextCursor: null,
      revision: '1',
    })
    .mockImplementationOnce(async () => {
      nextThumbnailGeneration();
      throw { code: 'BUSY', message: 'Preview request superseded.' };
    });
  start();
  expect(await screen.findByRole('button', { name: 'Person 1 1 photo' })).toBeVisible();
  expect(screen.getByText(/1 photo scanned · 0 skipped/)).toBeVisible();
  const generations = vi
    .mocked(libraryData)
    .mock.calls.flatMap(([request]) => (request.kind === 'thumbnails' ? [request.generation] : []));
  expect(generations).toEqual([first, String(BigInt(first) + 1n)]);
  expect(currentThumbnailGeneration()).toBe(generations[1]);
});

it('reports a busy preview without retrying when the gallery has not changed', async () => {
  vi.mocked(libraryData)
    .mockResolvedValueOnce({
      assets: [fixtureAsset('a')],
      total: 1,
      nextCursor: null,
      revision: '1',
    })
    .mockRejectedValueOnce({ code: 'BUSY', message: 'Preview cache maintenance is running.' });
  start();
  expect(
    await screen.findByText(/0 photos scanned · 1 skipped · Preview cache maintenance/),
  ).toBeVisible();
  expect(libraryData).toHaveBeenCalledTimes(2);
});

it('stops the worker and drops temporary groups when the catalog closes', async () => {
  vi.stubGlobal(
    'Worker',
    class extends WorkerFixture {
      postMessage(png: string | null) {
        if (png !== 'b') super.postMessage(png);
      }
    },
  );
  const view = start();
  await screen.findByRole('button', { name: 'Person 1 1 photo' });
  view.rerender(<People roots={[]} onRefresh={refresh} active={false} />);
  expect(terminate).not.toHaveBeenCalled();
  view.unmount();
  await waitFor(() => expect(terminate).toHaveBeenCalledOnce());
  render(<People roots={[]} onRefresh={refresh} />);
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Person 1 1 photo' })).toBeNull();
});

it('presents the folder chooser without starting a scan and keeps it available after empty results', async () => {
  vi.mocked(libraryData).mockResolvedValueOnce({
    assets: [],
    total: 0,
    nextCursor: null,
    revision: '1',
  });
  render(<People roots={[]} onRefresh={refresh} />);
  expect(screen.getByRole('radio', { name: 'All library folders' })).toBeChecked();
  expect(libraryData).not.toHaveBeenCalled();
  click('Scan photos');
  expect(await screen.findByRole('heading', { name: 'No photos scanned' })).toBeVisible();
  click('Scan photos');
  expect(await screen.findByRole('button', { name: 'Person 1 2 photos' })).toBeVisible();
});

it('shows one library summary without duplicate scope options and handles new folders', async () => {
  const root = {
    id: 'one',
    label: 'Photo library',
    fileCount: 10419,
    displayPath: 'fixture',
    mode: 'managed' as const,
    availability: 'online',
    filter: fixturePreferences().scanFilter,
    lastScan: null,
    isBase: true,
  };
  const view = render(<People roots={[root]} onRefresh={refresh} />);
  expect(screen.getByText('Photo library')).toBeVisible();
  expect(screen.getByText((10419).toLocaleString() + ' items')).toBeVisible();
  expect(screen.queryByRole('radio')).toBeNull();
  view.rerender(
    <People roots={[root, { ...root, id: 'two', label: 'Trips' }]} onRefresh={refresh} />,
  );
  expect(screen.getByRole('radiogroup', { name: 'Scan photos in' })).toBeVisible();
  expect(screen.getByRole('radio', { name: 'All library folders' })).toBeChecked();
  expect(libraryData).not.toHaveBeenCalled();
});

it('scans only the selected folder and leaves offline status visible', async () => {
  const root = {
    id: 'one',
    label: 'Trips',
    fileCount: 2,
    displayPath: 'fixture',
    mode: 'managed' as const,
    availability: 'online',
    filter: fixturePreferences().scanFilter,
    lastScan: null,
    isBase: false,
  };
  render(
    <People
      roots={[root, { ...root, id: 'two', label: 'Archive', availability: 'offline' }]}
      onRefresh={refresh}
    />,
  );
  const trips = screen.getByRole('radio', { name: /Trips/ });
  expect(screen.getByRole('radio', { name: /Archive · Offline/ })).toBeVisible();
  await act(async () => {
    fireEvent.click(trips);
  });
  expect(trips).toBeChecked();
  expect(libraryData).not.toHaveBeenCalled();
  click('Scan photos');
  await screen.findByRole('button', { name: 'Person 1 2 photos' });
  expect(libraryData).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'query', query: expect.objectContaining({ rootId: 'one' }) }),
    'page',
  );
});

it('does not tag on submit or cancel and confirms only the reviewed faces', async () => {
  const finish = holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 1 photo' }));
  expect(screen.getByRole('button', { name: 'Back to people' }).closest('header')).toBeNull();
  enterName('Sam');
  click('Tag 1 photo');
  expect(screen.getByText('Add “Sam” to 1 photo?')).toBeVisible();
  click('Cancel');
  expect(screen.getByRole('textbox')).toHaveValue('Sam');
  click('Tag 1 photo');
  await finish();
  const writes = () =>
    vi
      .mocked(libraryData)
      .mock.calls.filter(([r]) => r.kind === 'tag_person' || r.kind === 'edit_person');
  expect(writes()).toHaveLength(0);
  click('Confirm');
  await screen.findByText(/Tagged 1 photo/);
  expect(writes()).toEqual([
    [{ kind: 'tag_person', name: 'Sam', photos: [reviewed('a')] }, 'updated'],
  ]);
});

it('centres face outlines in landscape and portrait tiles', () => {
  const box = { x: 50, y: 50, width: 100, height: 80 };
  expect(faceRegion(400, 200, box)).toEqual({ left: 0.125, top: 0.375, width: 0.25, height: 0.2 });
  expect(faceRegion(200, 400, box)).toEqual({ left: 0.375, top: 0.125, width: 0.25, height: 0.2 });
});

it('restores the confirmed people on the correct faces regardless of detection order', async () => {
  const asset = {
    ...fixtureAsset('a'),
    tags: ['Family', 'Lee', 'Sam'],
    rotation: { version: 3, turns: 1, sourceChanged: false },
  };
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ assets: [asset], total: 1, nextCursor: null, revision: '1' })
    .mockResolvedValueOnce([
      { assetId: 'a', revision: asset.revision, edge: 512, state: 'ready', error: null },
    ])
    .mockResolvedValueOnce('a')
    .mockResolvedValueOnce({
      asset,
      root: {} as import('../../bindings').LibraryRoot,
      rawMetadata: null,
      companions: [],
      namedFaces: [
        { name: 'Lee', region: [0.6, 0.1, 0.3, 0.4] },
        { name: 'Sam', region: [0.201, 0.1, 0.3, 0.4] },
      ],
    });
  start();
  await screen.findByRole('button', { name: 'Sam 1 photo' });
  expect(screen.getByRole('button', { name: 'Lee 1 photo' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Family/ })).toBeNull();
  click('Sam 1 photo');
  click('Generated a.jpg');
  enterName('Lee');
  expect(screen.getByRole('button', { name: 'Replace on 1 photo' })).toBeDisabled();
  enterName('Robin');
  click('Replace on 1 photo');
  click('Confirm');
  await screen.findByRole('button', { name: 'Robin 1 photo' });
  expect(screen.getByRole('button', { name: 'Lee 1 photo' })).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'edit_person',
      previous: 'Sam',
      name: 'Robin',
      photos: [{ ...reviewed('a', 0.201), rotationVersion: 3 }],
    },
    'updated',
  );
});

it('leaves ambiguous or distant boxes unnamed and clips detections at the photo edge', () => {
  const face = {
    group: 0,
    portrait: '',
    region: faceRegion(100, 100, { x: -5, y: 70, width: 25, height: 40 }),
  };
  expect(face.region).toEqual({ left: 0, top: 0.7, width: 0.2, height: 0.3 });
  const saved = { name: 'Sam', region: [0, 0.7, 0.2, 0.3] as [number, number, number, number] };
  expect(savedPositions([face, face], [saved])).toEqual([undefined, undefined]);
  expect(savedPositions([face], [saved, { ...saved, name: 'Lee' }])).toEqual([undefined]);
  expect(savedPositions([face], [{ ...saved, region: [0.6, 0.2, 0.2, 0.3] }])).toEqual([undefined]);
});

it('restores reviewed regions and continues after the checked prefix without tagging', async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  const point = {
    rootId: null,
    cursor: null,
    offset: 0,
    processed: ['a'],
    checked: 1,
    scanned: 1,
    total: 5,
    omitted: 0,
    skipped: 0,
    detections: [
      {
        id: 'a',
        revision: 'fixture-revision',
        rotationVersion: 0,
        group: 0,
        region: [0, 0, 0.4, 0.4] as [number, number, number, number],
      },
    ],
  };
  vi.mocked(libraryData)
    .mockResolvedValueOnce(point)
    .mockResolvedValueOnce({
      asset: fixtureAsset('a'),
      root: {} as import('../../bindings').LibraryRoot,
      rawMetadata: null,
      companions: [],
    });
  const posts = vi.spyOn(WorkerFixture.prototype, 'postMessage');
  render(<People roots={[]} onRefresh={refresh} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Resume scan' }));
  await screen.findByRole('button', { name: 'Person 1 2 photos' });
  expect(posts.mock.calls.map(([value]) => value)).toEqual([
    1,
    { png: 'a', restore: point.detections },
    'b',
  ]);
  expect(library).toHaveBeenCalledWith({ kind: 'save_people_scan', checkpoint: null });
  expect(library).toHaveBeenLastCalledWith({ kind: 'end_people_scan', id: 'fixture-slot' });
  expect(refresh).not.toHaveBeenCalled();
  posts.mockRestore();
});

it('refuses to skip a changed page prefix after interruption and allows discarding the checkpoint', async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  const interrupted = {
    rootId: null,
    cursor: null,
    offset: 0,
    processed: ['changed'],
    checked: 1,
    total: 5,
    scanned: 0,
    skipped: 0,
    omitted: 0,
    detections: [],
  };
  vi.mocked(libraryData)
    .mockResolvedValueOnce(interrupted)
    .mockResolvedValueOnce({
      assets: [fixtureAsset('a')],
      total: 1,
      revision: '1',
      nextCursor: null,
    })
    .mockResolvedValueOnce(interrupted);
  render(<People roots={[]} onRefresh={refresh} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Resume scan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('library order changed');
  expect(library).not.toHaveBeenCalledWith({ kind: 'save_people_scan', checkpoint: null });
  fireEvent.click(await screen.findByRole('button', { name: 'Discard scan' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(library).toHaveBeenCalledWith({ kind: 'save_people_scan', checkpoint: null });
});

it('reserves missing anchors and keeps the first restored match for a person', () => {
  const groups = new FaceGroups();
  groups.reserve(2);
  groups.restore(1, Float32Array.of(1));
  groups.restore(1, Float32Array.of(2));
  expect(groups.assign([Float32Array.of(1), Float32Array.of(2)])).toEqual([1, 2]);
});

it('filters named and unnamed groups without changing their identity or losing the filter on return', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 2 photos' }));
  enterName('Sam');
  click('Tag 2 photos');
  click('Confirm');
  fireEvent.click(await screen.findByRole('button', { name: 'Unnamed' }));
  expect(screen.queryByRole('button', { name: 'Sam 2 photos' })).toBeNull();
  click('Person 2 1 photo');
  expect(screen.getByRole('complementary', { name: 'Person details' })).toBeVisible();
  click('Back to people');
  expect(screen.getByRole('button', { name: 'Unnamed' })).toHaveAttribute('aria-pressed', 'true');
  click('Named');
  expect(screen.queryByRole('button', { name: 'Person 2 1 photo' })).toBeNull();
  click('Sam 2 photos');
  expect(screen.getByRole('button', { name: 'Remove person' })).toBeDisabled();
  click('Back to people');
  click('All');
  expect(screen.getByRole('heading', { name: '2 people' })).toBeVisible();
  expect(refresh).toHaveBeenCalledOnce();
});

it('shows the Photos progress bar, saves mid-scan and keeps later matches untagged', async () => {
  const finish = holdLastPhoto();
  const bar = await screen.findByRole('progressbar', { name: 'Face scan progress' });
  await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '80'));
  click('Person 1 1 photo');
  enterName('Sam');
  click('Tag 1 photo');
  click('Confirm');
  await screen.findByText(/Tagged 1 photo/);
  expect(bar).toBeVisible();
  expect(terminate).not.toHaveBeenCalled();
  await finish();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  click('Person 1 1 photo');
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toBeVisible();
  click('Merge people');
  click('Sam 1 photo');
  click('Merge 1 photo');
  click('Confirm');
  expect(await screen.findByRole('button', { name: 'Sam 2 photos' })).toBeVisible();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('leaves incoming faces unchecked and keeps the draft when the scan finishes', async () => {
  const finish = holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 1 photo' }));
  enterName('Sam');
  await finish();
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(screen.getByRole('textbox')).toHaveValue('Sam');
  click('Tag 1 photo');
  click('Confirm');
  await screen.findByText(/Tagged 1 photo/);
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'tag_person', name: 'Sam', photos: [reviewed('a')] },
    'updated',
  );
});

it('keeps partial matches on cancel and blocks merging two faces from one photo', async () => {
  holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 1 photo' }));
  click('Cancel scan');
  await waitFor(() => expect(terminate).toHaveBeenCalledOnce());
  click('Merge people');
  click('Person 2 1 photo');
  enterName('Sam');
  expect(screen.getByRole('alert')).toHaveTextContent('same photo');
  expect(screen.getByRole('button', { name: 'Tag 2 photos' })).toBeDisabled();
  expect(refresh).not.toHaveBeenCalled();
});

it('replaces and removes one confirmed tag without editing other photos', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 2 photos' }));
  enterName('Sam');
  click('Tag 2 photos');
  click('Confirm');
  fireEvent.click(await screen.findByRole('button', { name: 'Sam 2 photos' }));
  click('Generated b.jpg');
  enterName('Lee');
  click('Replace on 1 photo');
  click('Confirm');
  fireEvent.click(await screen.findByRole('button', { name: 'Lee 1 photo' }));
  click('Generated b.jpg');
  click('Remove person from 1 photo');
  click('Confirm');
  await screen.findByText('Removed “Lee” from 1 photo.');
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  expect(
    vi.mocked(libraryData).mock.calls.flatMap(([r]) => (r.kind === 'edit_person' ? [r] : [])),
  ).toEqual([
    { kind: 'edit_person', previous: 'Sam', name: 'Lee', photos: [reviewed('b')] },
    { kind: 'edit_person', previous: 'Lee', name: null, photos: [reviewed('b')] },
  ]);
});

it('merges selected faces from separate unnamed groups in one reviewed write', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 2 photos' }));
  click('Generated a.jpg');
  click('Merge people');
  click('Person 2 1 photo');
  enterName('Sam');
  click('Tag 2 photos');
  click('Confirm');
  expect(await screen.findByRole('button', { name: 'Sam 2 photos' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Person 1 1 photo' })).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'tag_person',
      name: 'Sam',
      photos: [reviewed('b'), reviewed('a', 0.6)],
    },
    'updated',
  );
  expect(refresh).toHaveBeenCalledOnce();
});

it('edits an explicitly chosen tag after a rescan and keeps the selection on conflict', async () => {
  vi.mocked(libraryData).mockResolvedValueOnce({
    assets: [{ ...fixtureAsset('b'), tags: ['Family', 'Jo'] }],
    total: 1,
    nextCursor: null,
    revision: '1',
  });
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 1 photo' }));
  expect(screen.queryByRole('button', { name: /Remove person/ })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Existing tag on this photo' }), {
    target: { value: 'Jo' },
  });
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('A person tag changed.'));
  click('Remove person from 1 photo');
  click('Confirm');
  expect(await screen.findByRole('alert')).toHaveTextContent('A person tag changed.');
  expect(screen.getByRole('combobox')).toHaveValue('Jo');
  expect(refresh).not.toHaveBeenCalled();
  click('Remove person from 1 photo');
  click('Confirm');
  await screen.findByText('Removed “Jo” from 1 photo.');
  click('Person 1 1 photo');
  expect(screen.queryByRole('option', { name: 'Jo' })).toBeNull();
  expect(screen.getByRole('option', { name: 'Family' })).toBeInTheDocument();
});

it('preserves later results when a tag write completes after the worker', async () => {
  const finish = holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 1 photo' }));
  enterName('Sam');
  let commit!: () => void;
  vi.mocked(libraryData).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        commit = () => resolve(1);
      }),
  );
  click('Tag 1 photo');
  click('Confirm');
  await finish();
  expect(screen.getByRole('button', { name: 'Back to people' })).toBeDisabled();
  await act(async () => commit());
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  click('Person 1 1 photo');
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toBeVisible();
});

it('groups by the closest anchor, without chaining or matching two faces in one photo', () => {
  const groups = new FaceGroups();
  const face = (value: number) => Float32Array.of(value, 0);
  expect(groups.assign([face(0), face(0.9)])).toEqual([0, 1]);
  expect(groups.assign([face(0.48), face(0.49)])).toEqual([1, 0]);
  expect(groups.assign([face(1.3)])).toEqual([1]);
  expect(groups.assign([face(1.6)])).toEqual([2]);
});
it('pages through still photos, reports gaps and tags only confirmed matches with an existing name', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 2 photos' }));
  expect(terminate).toHaveBeenCalledOnce();
  const calls = vi.mocked(libraryData).mock.calls.map(([request]) => request);
  expect(
    calls.flatMap((r) => (r.kind === 'thumbnails' ? r.keys.map((k) => k.assetId) : [])),
  ).toEqual(['a', 'offline', 'b']);
  expect(calls.filter((r) => r.kind === 'viewer_action')).toHaveLength(2);
  expect(calls.some((r) => r.kind === 'tag_person')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Show photos' }));
  expect(screen.getAllByRole('img', { name: /Generated [ab]\.jpg/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Generated b.jpg' }));
  const input = screen.getByRole('textbox', { name: 'Person’s name' });
  fireEvent.focus(input);
  fireEvent.click(await screen.findByRole('button', { name: '李, Zoë' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tag 1 photo' }));
  click('Confirm');
  expect(await screen.findByText(/Tagged 1 photo with/)).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'tag_person', photos: [reviewed('a')], name: '李, Zoë' },
    'updated',
  );
  expect(refresh).toHaveBeenCalledOnce();
  expect(screen.getByText(/2 photos scanned · 2 skipped/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Person 2 1 photo' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Person 1 1 photo' }));
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
it('keeps a failed group editable, validates UTF-8 and saves all reviewed photos together', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Person 1 2 photos' }));
  const input = screen.getByRole('textbox', { name: 'Person’s name' });
  const save = screen.getByRole('button', { name: 'Tag 2 photos' });
  fireEvent.change(input, { target: { value: '李'.repeat(43) } });
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: '  Yara  ' } });
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Selection changed'));
  fireEvent.click(save);
  click('Confirm');
  expect(await screen.findByRole('alert')).toHaveTextContent('Selection changed');
  expect(input).toHaveValue('  Yara  ');
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(save);
  click('Confirm');
  expect(await screen.findByText(/Tagged 2 photos/)).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'tag_person',
      photos: [reviewed('a'), reviewed('b')],
      name: 'Yara',
    },
    'updated',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear results' }));
  expect(await screen.findByRole('button', { name: 'Scan photos' })).toBeVisible();
});
it('shows errors and lets the user retry or cancel without tagging', async () => {
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Catalog unavailable'));
  start();
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
  vi.stubGlobal(
    'Worker',
    class extends WorkerFixture {
      postMessage() {}
    },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  const loading = await screen.findByRole('progressbar', { name: 'Face scan progress' });
  expect(loading).not.toHaveAttribute('aria-valuenow');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel scan' }));
  await waitFor(() => expect(terminate).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeEnabled();
  expect(refresh).not.toHaveBeenCalled();
});

it('returns to the same gallery page after reviewing a group', async () => {
  vi.mocked(libraryData).mockResolvedValueOnce({
    assets: [fixtureAsset('one'), fixtureAsset('two'), fixtureAsset('three')],
    total: 3,
    revision: '1',
    nextCursor: null,
  });
  let group = 0;
  vi.stubGlobal(
    'Worker',
    class extends WorkerFixture {
      postMessage(png: string | null) {
        const faces = png
          ? Array.from({ length: 13 }, () => ({
              group: group++,
              region: { left: 0, top: 0, width: 0.4, height: 0.4 },
              portrait: 'data:image/jpeg;base64,AA==',
            }))
          : [];
        queueMicrotask(() => this.onmessage?.({ data: png ? { faces, omitted: 0 } : 'ready' }));
      }
    },
  );
  start();
  const next = await screen.findByRole('button', { name: 'Next' });
  const first = screen.getByRole('button', { name: 'Person 1 1 photo' });
  expect(first.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Person 1' }));
  fireEvent.click(next);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Person 38' }));
  expect(screen.getByText('2 selected')).toBeVisible();
  click('Clear selection');
  fireEvent.click(screen.getByRole('button', { name: 'Person 38 1 photo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Back to people' }));
  expect(screen.getByText('37–39 of 39')).toBeVisible();
});

it('distinguishes an empty scan from a matcher failure', async () => {
  vi.mocked(libraryData).mockResolvedValueOnce({
    assets: [],
    total: 0,
    revision: '1',
    nextCursor: null,
  });
  start();
  expect(await screen.findByText('No photos scanned')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear results' }));
  await screen.findByRole('button', { name: 'Scan photos' });
  vi.stubGlobal(
    'Worker',
    class extends WorkerFixture {
      postMessage() {
        queueMicrotask(() => this.onmessage?.({ data: 'failed' }));
      }
    },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Scan photos' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('local face matcher');
  expect(terminate).toHaveBeenCalledTimes(2);
});

it('hides only the reviewed face on this computer and restores it after a new scan', async () => {
  const scan = () => {
    const view = render(<People roots={[]} catalogId="test-hidden" onRefresh={refresh} />);
    click('Scan photos');
    return view;
  };
  const view = scan();
  await screen.findByRole('button', { name: 'Person 1 2 photos' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Person 2' }));
  click('Hide person');
  expect(screen.queryByRole('button', { name: 'Person 2 1 photo' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Person 1 2 photos' })).toBeVisible();
  view.unmount();
  scan();
  await screen.findByRole('button', { name: 'Person 1 2 photos' });
  expect(screen.queryByRole('button', { name: 'Person 2 1 photo' })).toBeNull();
  click('Hidden');
  click('Show Person 2');
  expect(screen.getByRole('button', { name: 'Person 2 1 photo' })).toBeVisible();
  expect(localStorage.getItem('stillharbour.people.hidden.v1.test-hidden')).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
});

it('merges checked people in one confirmation and prevents duplicate faces from a photo', async () => {
  start();
  await screen.findByRole('button', { name: 'Person 1 2 photos' });
  for (const n of [1, 2])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Person ' + n }));
  click('Merge people');
  expect(screen.getByText('3 of 3 selected')).toBeVisible();
  enterName('Sam');
  expect(screen.getByRole('button', { name: 'Merge 3 photos' })).toBeDisabled();
  fireEvent.click(screen.getAllByRole('button', { name: 'Generated a.jpg' })[0]!);
  click('Merge 2 photos');
  expect(refresh).not.toHaveBeenCalled();
  click('Confirm');
  expect(await screen.findByRole('button', { name: 'Sam 2 photos' })).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'merge_people',
      name: 'Sam',
      photos: [
        { photo: reviewed('b'), previous: null },
        { photo: reviewed('a', 0.6), previous: null },
      ],
    },
    'updated',
  );
  expect(refresh).toHaveBeenCalledOnce();
});

it('drops the same queued ticket on cancellation before creating a matcher', async () => {
  vi.mocked(library).mockResolvedValueOnce({ kind: 'people_scan_waiting', data: 'faces:waiting' });
  const worker = vi.spyOn(WorkerFixture.prototype, 'postMessage');
  start();
  await screen.findByText('Face scan queued');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel scan' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'end_people_scan', id: 'faces:waiting' }),
  );
  expect(worker).not.toHaveBeenCalled();
  worker.mockRestore();
});

it('holds at a completed photo until the same paused face scan gets its next turn', async () => {
  let granted = false;
  let checked = 0;
  vi.mocked(library).mockImplementation(async (request) => {
    if (request.kind === 'begin_people_scan')
      return { kind: 'people_scan_slot', data: 'faces:active' };
    if (request.kind === 'save_people_scan' && request.checkpoint) {
      checked++;
      if (checked === 1) return { kind: 'people_scan_waiting', data: 'faces:active' };
    }
    if (request.kind === 'poll_people_scan')
      return granted
        ? { kind: 'people_scan_slot', data: request.id }
        : { kind: 'people_scan_waiting', data: request.id };
    return { kind: 'done' };
  });
  const view = start();
  await waitFor(
    () => expect(library).toHaveBeenCalledWith({ kind: 'poll_people_scan', id: 'faces:active' }),
    { timeout: 3000 },
  );
  view.rerender(<People roots={[]} onRefresh={refresh} queueState="paused" />);
  expect(await screen.findByText('Face scan paused')).toBeVisible();
  expect(checked).toBe(1);
  granted = true;
  await waitFor(
    () => expect(library).toHaveBeenCalledWith({ kind: 'end_people_scan', id: 'faces:active' }),
    { timeout: 3000 },
  );
  expect(checked).toBe(5);
  expect(
    vi.mocked(library).mock.calls.filter(([request]) => request.kind === 'begin_people_scan'),
  ).toHaveLength(1);
});

it('reports saved reference preparation and the selected backend separately from scanned photos', () => {
  const progress = { checked: 1, total: 5, scanned: 0, skipped: 0, omitted: 0, issue: '' };
  expect(
    faceScanProgress({ ...progress, preparing: { current: 2, total: 3 }, backend: 'webgl' }, 0),
  ).toEqual({
    value: undefined,
    description: 'Preparing saved faces · Photo 2 of 3 · WebGL',
  });
  expect(faceScanProgress({ ...progress, backend: 'cpu' }, 0).description).toContain(' · CPU');
  expect(faceScanProgress(progress, 0).description).not.toMatch(/CPU|WebGL/);
});

it('bounds references per group and combines shared reference photos without opening a worker', async () => {
  const posts = vi.spyOn(WorkerFixture.prototype, 'postMessage');
  const photos: CachedPersonPhoto[] = ['a', 'b', 'c', 'd'].map((id) => ({
    asset: fixtureAsset(id),
    namedFaces: [],
    faces: [
      { key: 'first', region: [0.1, 0.1, 0.3, 0.4] },
      { key: 'second', region: [0.6, 0.1, 0.3, 0.4] },
    ],
  }));
  vi.mocked(libraryData).mockResolvedValueOnce({ checked: 4, next: null, photos });
  const saved = await readSavedPeople(null, new AbortController().signal);
  expect([...saved.anchors.keys()]).toEqual(['a', 'b', 'c']);
  for (const entry of saved.anchors.values())
    expect(entry.faces.map((face) => face.group)).toEqual([0, 1]);
  expect(saved.groups.map((group) => group.faces.length)).toEqual([4, 4]);
  expect(posts).not.toHaveBeenCalled();
});

it('opens saved People without a worker, skips unchanged photos and supports full rescans', async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  const requestData = vi.mocked(libraryData).getMockImplementation()!;
  const posts = vi.spyOn(WorkerFixture.prototype, 'postMessage');
  const savedKey = '08240213-2297-42d0-be06-894c4dff1000';
  let newPhoto = false;
  vi.mocked(libraryData).mockImplementation(async (request, kind) => {
    if (request.kind === 'read_people_scan') return null;
    if (request.kind === 'people_cache_page')
      return {
        checked: 2,
        next: null,
        photos: [
          {
            asset: fixtureAsset('a'),
            namedFaces: [],
            faces: [{ key: savedKey, region: [0, 0.1, 0.3, 0.4] }],
          },
        ],
      };
    if (request.kind === 'query')
      return {
        assets: [fixtureAsset('a'), fixtureAsset('b')],
        revision: '1',
        nextCursor: null,
        total: 2,
      };
    if (request.kind === 'people_cache_hits') return newPhoto ? ['a'] : ['a', 'b'];
    return requestData(request, kind);
  });
  vi.mocked(library).mockImplementation(async (request) =>
    request.kind === 'begin_people_scan' || request.kind === 'poll_people_scan'
      ? { kind: 'people_scan_slot', data: 'faces:saved' }
      : { kind: 'done' },
  );
  render(<People catalogId="generated" roots={[]} onRefresh={refresh} />);
  expect(await screen.findByRole('button', { name: 'Person 1 1 photo' })).toBeVisible();
  expect(posts).not.toHaveBeenCalled();
  click('Scan changes');
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'end_people_scan', id: 'faces:saved' }),
  );
  expect(posts).not.toHaveBeenCalled();
  expect(screen.getByText(/2 photos reused/)).toBeVisible();
  const checkpoints = vi
    .mocked(library)
    .mock.calls.flatMap(([request]) =>
      request.kind === 'save_people_scan' && request.checkpoint ? [request.checkpoint] : [],
    );
  expect(checkpoints).toMatchObject([{ checked: 2, processed: ['a', 'b'], scanned: 0 }]);
  newPhoto = true;
  click('Scan changes');
  expect(await screen.findByRole('button', { name: 'Person 1 2 photos' })).toBeVisible();
  expect(posts).toHaveBeenCalledWith(
    expect.objectContaining({
      png: 'a',
      referencesOnly: true,
      restore: [expect.objectContaining({ group: 0 })],
    }),
  );
  expect(posts.mock.calls.flatMap(([value]) => (typeof value === 'string' ? [value] : []))).toEqual(
    ['b'],
  );
  expect(library).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'cache_people_photo',
      photo: expect.objectContaining({
        id: 'b',
        faces: [expect.objectContaining({ key: savedKey })],
      }),
    }),
  );
  posts.mockClear();
  click('Rescan all');
  await waitFor(() =>
    expect(
      posts.mock.calls.flatMap(([value]) => (typeof value === 'string' ? [value] : [])),
    ).toEqual(['a', 'b']),
  );
  await screen.findByRole('button', { name: 'Scan changes' });
  posts.mockRestore();
});

it('pauses and resumes the active native ticket from People', async () => {
  vi.mocked(library).mockImplementation(async (request) =>
    request.kind === 'begin_people_scan' || request.kind === 'poll_people_scan'
      ? { kind: 'people_scan_waiting', data: 'faces:pause' }
      : { kind: 'done' },
  );
  const view = start();
  fireEvent.click(await screen.findByRole('button', { name: 'Pause scan' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({
      kind: 'activity_control',
      job_id: 'faces:pause',
      action: 'pause',
    }),
  );
  view.rerender(<People roots={[]} onRefresh={refresh} queueState="paused" />);
  click('Resume scan');
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({
      kind: 'activity_control',
      job_id: 'faces:pause',
      action: 'resume',
    }),
  );
  click('Cancel scan');
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'end_people_scan', id: 'faces:pause' }),
  );
});
