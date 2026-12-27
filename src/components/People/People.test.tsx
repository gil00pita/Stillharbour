import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { currentThumbnailGeneration, libraryData, nextThumbnailGeneration } from '../../ipc';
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
  expect(await screen.findByRole('button', { name: 'Group 1 1 photo' })).toBeVisible();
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
  await screen.findByRole('button', { name: 'Group 1 1 photo' });
  view.rerender(<People roots={[]} onRefresh={refresh} active={false} />);
  expect(terminate).not.toHaveBeenCalled();
  view.unmount();
  await waitFor(() => expect(terminate).toHaveBeenCalledOnce());
  render(<People roots={[]} onRefresh={refresh} />);
  expect(screen.getByRole('button', { name: 'Scan photos' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Group 1 1 photo' })).toBeNull();
});

it('presents the folder chooser without starting a scan and keeps it available after empty results', async () => {
  vi.mocked(libraryData).mockResolvedValueOnce({
    assets: [],
    total: 0,
    nextCursor: null,
    revision: '1',
  });
  render(<People roots={[]} onRefresh={refresh} />);
  expect(screen.getByRole('combobox', { name: 'Scan photos in' })).toHaveValue('');
  expect(libraryData).not.toHaveBeenCalled();
  click('Scan photos');
  expect(await screen.findByRole('heading', { name: 'No photos scanned' })).toBeVisible();
  click('Scan photos');
  expect(await screen.findByRole('button', { name: 'Group 1 2 photos' })).toBeVisible();
});

it('filters named and unnamed groups without changing their identity or losing the filter on return', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 2 photos' }));
  enterName('Sam');
  click('Tag 2 photos');
  fireEvent.click(await screen.findByRole('button', { name: 'Unnamed' }));
  expect(screen.queryByRole('button', { name: 'Sam 2 photos' })).toBeNull();
  click('Group 2 1 photo');
  expect(screen.getByRole('complementary', { name: 'Person details' })).toBeVisible();
  click('All groups');
  expect(screen.getByRole('button', { name: 'Unnamed' })).toHaveAttribute('aria-pressed', 'true');
  click('Named');
  expect(screen.queryByRole('button', { name: 'Group 2 1 photo' })).toBeNull();
  click('Sam 2 photos');
  expect(screen.getByRole('button', { name: 'Remove person' })).toBeDisabled();
  click('All groups');
  click('All');
  expect(screen.getByRole('heading', { name: '2 face groups' })).toBeVisible();
  expect(refresh).toHaveBeenCalledOnce();
});

it('shows the Photos progress bar, saves mid-scan and keeps later matches untagged', async () => {
  const finish = holdLastPhoto();
  const bar = screen.getByRole('progressbar', { name: 'Face scan progress' });
  expect(bar).not.toHaveAttribute('aria-valuenow');
  await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '80'));
  click('Group 1 1 photo');
  enterName('Sam');
  click('Tag 1 photo');
  await screen.findByText(/Tagged 1 photo/);
  expect(bar).toBeVisible();
  expect(terminate).not.toHaveBeenCalled();
  await finish();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  click('Group 3 1 photo');
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toBeVisible();
  click('Merge groups');
  click('Sam 1 photo');
  click('Merge 1 photo');
  expect(await screen.findByRole('button', { name: 'Sam 2 photos' })).toBeVisible();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('leaves incoming faces unchecked and keeps the draft when the scan finishes', async () => {
  const finish = holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 1 photo' }));
  enterName('Sam');
  await finish();
  expect(screen.getByRole('button', { name: 'Generated b.jpg' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(screen.getByRole('textbox')).toHaveValue('Sam');
  click('Tag 1 photo');
  await screen.findByText(/Tagged 1 photo/);
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'tag_person', name: 'Sam', photos: [['a', 'fixture-revision']] },
    'updated',
  );
});

it('keeps partial matches on cancel and blocks merging two faces from one photo', async () => {
  holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 1 photo' }));
  click('Cancel scan');
  await waitFor(() => expect(terminate).toHaveBeenCalledOnce());
  click('Merge groups');
  click('Group 2 1 photo');
  enterName('Sam');
  expect(screen.getByRole('alert')).toHaveTextContent('same photo');
  expect(screen.getByRole('button', { name: 'Tag 2 photos' })).toBeDisabled();
  expect(refresh).not.toHaveBeenCalled();
});

it('replaces and removes one confirmed tag without editing other photos', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 2 photos' }));
  enterName('Sam');
  click('Tag 2 photos');
  fireEvent.click(await screen.findByRole('button', { name: 'Sam 2 photos' }));
  click('Generated b.jpg');
  enterName('Lee');
  click('Replace on 1 photo');
  fireEvent.click(await screen.findByRole('button', { name: 'Lee 1 photo' }));
  click('Generated b.jpg');
  click('Remove person from 1 photo');
  await screen.findByText('Removed “Lee” from 1 photo.');
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  expect(
    vi.mocked(libraryData).mock.calls.flatMap(([r]) => (r.kind === 'edit_person' ? [r] : [])),
  ).toEqual([
    { kind: 'edit_person', previous: 'Sam', name: 'Lee', photos: [['b', 'fixture-revision']] },
    { kind: 'edit_person', previous: 'Lee', name: null, photos: [['b', 'fixture-revision']] },
  ]);
});

it('merges selected faces from separate unnamed groups in one reviewed write', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 2 photos' }));
  click('Generated a.jpg');
  click('Merge groups');
  click('Group 2 1 photo');
  enterName('Sam');
  click('Tag 2 photos');
  expect(await screen.findByRole('button', { name: 'Sam 2 photos' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Group 2 1 photo' })).toBeVisible();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'tag_person',
      name: 'Sam',
      photos: [
        ['b', 'fixture-revision'],
        ['a', 'fixture-revision'],
      ],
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
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 1 photo' }));
  expect(screen.queryByRole('button', { name: /Remove person/ })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Existing tag on this photo' }), {
    target: { value: 'Jo' },
  });
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('A person tag changed.'));
  click('Remove person from 1 photo');
  expect(await screen.findByRole('alert')).toHaveTextContent('A person tag changed.');
  expect(screen.getByRole('combobox')).toHaveValue('Jo');
  expect(refresh).not.toHaveBeenCalled();
  click('Remove person from 1 photo');
  await screen.findByText('Removed “Jo” from 1 photo.');
  click('Group 1 1 photo');
  expect(screen.queryByRole('option', { name: 'Jo' })).toBeNull();
  expect(screen.getByRole('option', { name: 'Family' })).toBeInTheDocument();
});

it('preserves later results when a tag write completes after the worker', async () => {
  const finish = holdLastPhoto();
  fireEvent.click(await screen.findByRole('button', { name: 'Group 1 1 photo' }));
  enterName('Sam');
  let commit!: () => void;
  vi.mocked(libraryData).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        commit = () => resolve(1);
      }),
  );
  click('Tag 1 photo');
  await finish();
  expect(screen.getByRole('button', { name: 'All groups' })).toBeDisabled();
  await act(async () => commit());
  expect(screen.getByRole('button', { name: 'Sam 1 photo' })).toBeVisible();
  click('Group 3 1 photo');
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
