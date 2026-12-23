import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { libraryData } from '../../ipc';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { People } from '@/components/People';
import { FaceGroups } from './face-groups';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: () => 'thumbnail://cache/' }));

const terminate = vi.fn();
const refresh = vi.fn(async () => {});
class WorkerFixture {
  onmessage?: (event: { data: unknown }) => void;
  terminate = terminate;
  postMessage(png: string | null) {
    const faces = (png === 'a' ? [0, 1] : [0]).map((group) => ({
      group,
      portrait: 'data:image/jpeg;base64,AA==',
    }));
    queueMicrotask(() => this.onmessage?.({ data: png ? { faces, omitted: 0 } : 'ready' }));
  }
}

beforeEach(() => {
  vi.clearAllMocks();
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
      case 'viewer_action':
        return request.key.assetId;
      case 'catalog_metadata':
        return { kind: 'tag_usage', data: [{ label: '李, Zoë', count: 3 }] };
      case 'tag_person':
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
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 2 photos' }));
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
  expect(await screen.findByText(/Tagged 1 photo with/)).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'tag_person', photos: [['a', 'fixture-revision']], name: '李, Zoë' },
    'updated',
  );
  expect(refresh).toHaveBeenCalledOnce();
  expect(screen.getByText(/2 photos scanned · 2 skipped/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Group 2 1 photo' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Group 3 1 photo' }));
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
it('keeps a failed group editable, validates UTF-8 and saves all reviewed photos together', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 2 photos' }));
  const input = screen.getByRole('textbox', { name: 'Person’s name' });
  const save = screen.getByRole('button', { name: 'Tag 2 photos' });
  fireEvent.change(input, { target: { value: '李'.repeat(43) } });
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: '  Yara  ' } });
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Selection changed'));
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Selection changed');
  expect(input).toHaveValue('  Yara  ');
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(save);
  expect(await screen.findByText(/Tagged 2 photos/)).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'tag_person',
      photos: [
        ['a', 'fixture-revision'],
        ['b', 'fixture-revision'],
      ],
      name: 'Yara',
    },
    'updated',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear results' }));
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeVisible();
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
              portrait: 'data:image/jpeg;base64,AA==',
            }))
          : [];
        queueMicrotask(() => this.onmessage?.({ data: png ? { faces, omitted: 0 } : 'ready' }));
      }
    },
  );
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByRole('button', { name: 'Group 38 1 photo' }));
  fireEvent.click(screen.getByRole('button', { name: 'All groups' }));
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
