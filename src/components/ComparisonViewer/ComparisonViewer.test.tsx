import { fireEvent, render, screen } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import { libraryData } from '../../ipc';
import type { LibraryStatus } from '../../bindings';
import { ComparisonViewer } from '@/components/ComparisonViewer';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { defaultFilter } from '../../library/model';
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: () => 'thumbnail://cache/' }));
const assets = [fixtureAsset('a'), fixtureAsset('b')];
const status: LibraryStatus = {
  roots: [
    {
      id: 'generated-root',
      label: 'Generated fixture',
      displayPath: 'Generated fixture',
      mode: 'referenced',
      isBase: true,
      availability: 'offline',
      filter: defaultFilter,
      lastScan: null,
      fileCount: 2,
    },
  ],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'thumbnails')
        return request.keys.map((key) => ({ ...key, state: 'ready', error: null }));
      throw new Error('Unexpected request');
    });
});
it('distinguishes an offline original library from catalog presence while showing cached previews', async () => {
  render(<ComparisonViewer assets={assets} status={status} onClose={vi.fn()} onError={vi.fn()} />);
  expect(await screen.findByRole('img', { name: assets[0]!.name })).toBeVisible();
  expect(screen.getAllByText(/Catalog: present · Original library: offline/)).toHaveLength(2);
  expect(screen.getByText(/does not establish exact duplicates/)).toBeVisible();
});
it('keeps the full filename available separately from comparison status', async () => {
  const name = 'Northumberland-'.repeat(12) + '2026.jpg';
  const pair = [{ ...assets[0]!, name }, assets[1]!];
  render(<ComparisonViewer assets={pair} status={status} onClose={vi.fn()} onError={vi.fn()} />);
  expect(await screen.findByRole('img', { name })).toBeVisible();
  expect(screen.getByText(name)).toHaveAttribute('title', name);
  expect(screen.getAllByText(/Catalog: present · Original library: offline/)).toHaveLength(2);
});
it('reports a failed cached comparison image without implying original damage', async () => {
  render(<ComparisonViewer assets={assets} status={status} onClose={vi.fn()} onError={vi.fn()} />);
  fireEvent.error(await screen.findByRole('img', { name: assets[0]!.name }));
  fireEvent.error(await screen.findByRole('img', { name: assets[0]!.name }));
  expect(screen.getByRole('status')).toHaveTextContent(
    'Cached preview failed to load. The original has not been changed.',
  );
});

it('keeps smaller indexed comparison previews available when the512px tier is unavailable', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) =>
    request.kind === 'thumbnails'
      ? request.keys.map((key) => ({
          ...key,
          state: 'unavailable',
          fallbackEdge: 32,
          error: 'Reconnect the original',
        }))
      : [],
  );
  render(<ComparisonViewer assets={assets} status={status} onClose={vi.fn()} onError={vi.fn()} />);
  expect(await screen.findByRole('img', { name: assets[0]!.name })).toHaveAttribute(
    'src',
    expect.stringContaining('/32/'),
  );
});
