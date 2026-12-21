import { act, renderHook, waitFor } from '../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import { libraryData } from '../ipc';
import type { LibraryStatus, SelectionToken } from '../bindings';
import { useLibraryController } from '@/hooks/use-library-controller';
import { fixtureAsset } from '../library/__tests__/fixtures';
import { defaultQuery } from '../library/model';
vi.mock('../ipc', async (original) => ({
  ...(await original<typeof import('../ipc')>()),
  libraryData: vi.fn(),
}));
const assets = ['a', 'b', 'c', 'd'].map((id) => fixtureAsset(id));
const status: LibraryStatus = {
  roots: [],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
function setup() {
  return renderHook(() => useLibraryController({ status, section: 'Photos', onError, onRefresh }));
}
const onError = vi.fn();
const onRefresh = vi.fn(async () => {});
beforeEach(() => {
  onError.mockClear();
  onRefresh.mockClear();
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'query' || request.kind === 'seek_date' || request.kind === 'seek_asset')
        return { assets, total: 500, nextCursor: 'next-page', revision: '1' };
      if (request.kind === 'date_buckets') return [];
      if (request.kind === 'freeze_selection') return { id: 'frozen', count: 500, revision: '1' };
      if (request.kind === 'annotate') return assets.length;
      throw new Error(`Unexpected request ${request.kind}`);
    });
});
it('replaces optional filters without escaping a tag album when selecting all', async () => {
  const scope = { ...defaultQuery, tag: '家族', includeMissing: true };
  const { result } = renderHook(() =>
    useLibraryController({
      status,
      section: 'Photos',
      initialQuery: scope,
      albumScope: scope,
      onError,
      onRefresh,
    }),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() =>
    result.current.filter({
      tag: 'other',
      tagDescendants: true,
      rejected: false,
      minRating: 4,
      placeId: 'city',
    }),
  );
  expect(result.current.query.tag).toBe(scope.tag);
  act(() => result.current.replaceQuery(defaultQuery));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.query.rejected).toBeUndefined();
  expect(result.current.query.minRating).toBeUndefined();
  expect(result.current.query.placeId).toBeUndefined();
  await act(async () => {
    await result.current.freeze();
  });
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'freeze_selection',
      query: expect.objectContaining({ tag: scope.tag, tagDescendants: false }),
    },
    'selection',
  );
});
it('expands an individual choice to the full filtered query and marks loaded rows', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.filter({ favoritesOnly: true }));
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.select('b', false));
  await act(async () => {
    await result.current.freeze();
  });
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'freeze_selection', query: expect.objectContaining({ favoritesOnly: true }) },
    'selection',
  );
  expect(result.current.selection.scope).toEqual({ kind: 'token', id: 'frozen' });
  expect(result.current.selection.count).toBe(500);
  expect([...result.current.selection.checkedIds]).toEqual(['a', 'b', 'c', 'd']);
  expect(result.current.selection.ids.size).toBe(0);
  act(() => result.current.clear());
  expect(result.current.selection.checkedIds.size).toBe(0);
});
it('does not replace a newer manual choice with a late selection or a different catalog revision', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => {
    const pending = result.current.freeze();
    result.current.clear();
    result.current.select('b', false);
    expect(await pending).toBe(false);
  });
  vi.mocked(libraryData).mockResolvedValueOnce({ id: 'changed', count: 510, revision: '2' });
  await act(async () => {
    expect(await result.current.freeze()).toBe(false);
  });
  expect(result.current.selection.scope).toEqual({ kind: 'ids', ids: ['b'] });
});
it('reports an oversized group without partially changing the selection', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.select('a', false));
  act(() => result.current.selectGroup(Array.from({ length: 500 }, (_, i) => String(i))));
  expect(onError).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining('500 individual') }),
  );
  expect(result.current.selection.scope).toEqual({ kind: 'ids', ids: ['a'] });
});
it('retains the sought month while progressively loading subsequent rows', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.jump('2020-06'));
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'seek_date', period: '2020-06' }),
      'page',
    ),
  );
  await waitFor(() => expect(result.current.feed.busy).toBe(false));
  act(() => result.current.next());
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'query', cursor: 'next-page' }),
      'page',
    ),
  );
  expect(result.current.browse.period).toBe('2020-06');
});
it('selects only the visible ordered range and keeps a failed batch explicit', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.select('b', false));
  act(() => result.current.select('d', true));
  expect([...result.current.selection.ids]).toEqual(['b', 'c', 'd']);
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Catalog write refused'));
  await act(async () => {
    await expect(
      result.current.annotate({ favorite: true, rating: null, tags: null }),
    ).rejects.toThrow('Catalog write refused');
  });
  expect(result.current.selection.count).toBe(3);
  expect(onRefresh).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalled();
});
it('discards a late all-results selection after the filters change', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  let resolve!: (token: SelectionToken) => void;
  const deferred = new Promise<SelectionToken>((done) => {
    resolve = done;
  });
  vi.mocked(libraryData).mockImplementationOnce(async () => deferred);
  let freeze!: Promise<boolean>;
  act(() => {
    freeze = result.current.freeze();
  });
  act(() => result.current.filter({ name: 'changed' }));
  await act(async () => {
    resolve({ id: 'old-query', count: 500, revision: '1' });
    await freeze;
  });
  expect(result.current.selection.frozen).toBe(false);
  expect(result.current.selection.count).toBe(0);
});
