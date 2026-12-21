import { act, renderHook, waitFor } from '../test/render';
import { afterEach, expect, it, vi } from 'vitest';
import type { ThumbnailKey, ThumbnailResult } from '../bindings';
import { libraryData } from '../ipc';
import { previewKey, usePreviews } from './previews';

vi.mock('../ipc', async (original) => ({
  ...(await original<typeof import('../ipc')>()),
  libraryData: vi.fn(),
}));
const onError = vi.fn();
const keys = [32, 512].map((edge) => ({ assetId: 'photo', revision: 'same-revision', edge }));
function result(key: ThumbnailKey, state = 'ready'): ThumbnailResult {
  return { ...key, state, error: null };
}
function delayedBatch() {
  let finish!: (items: ThumbnailResult[]) => void;
  const delayed = new Promise<ThumbnailResult[]>((resolve) => {
    finish = resolve;
  });
  return { delayed, finish };
}
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('uses one generation for tiny work and cache-only clear lookups, then enables clear work on settle', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind !== 'thumbnails') throw new Error('Unexpected request');
    return request.keys.map((key) => result(key));
  });
  const { result: hook, rerender } = renderHook(
    ({ threshold }: { threshold: number | undefined }) =>
      usePreviews(keys, onError, true, threshold),
    { initialProps: { threshold: 32 as number | undefined } },
  );
  await waitFor(() => expect(hook.current.results[previewKey(keys[1]!)]?.state).toBe('ready'));
  const requests = vi.mocked(libraryData).mock.calls.map(([request]) => request);
  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({ kind: 'thumbnails', keys: [keys[0]] });
  expect(requests[1]).toMatchObject({ kind: 'thumbnails', keys: [keys[1]], cache_only: true });
  expect(requests[0]?.kind === 'thumbnails' && requests[0].generation).toBe(
    requests[1]?.kind === 'thumbnails' && requests[1].generation,
  );
  rerender({ threshold: undefined });
  await waitFor(() => expect(libraryData).toHaveBeenCalledTimes(3));
  expect(vi.mocked(libraryData).mock.calls[2]?.[0]).toMatchObject({ kind: 'thumbnails', keys });
  expect(hook.current.results[previewKey(keys[1]!)]?.state).toBe('ready');
});

it('observes a newly completed rendition at200ms rather than waiting750ms', async () => {
  vi.useFakeTimers();
  vi.mocked(libraryData)
    .mockResolvedValueOnce([result(keys[0]!, 'pending')])
    .mockResolvedValueOnce([result(keys[0]!)]);
  const { result: hook } = renderHook(() => usePreviews([keys[0]!], onError));
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(199);
  });
  expect(libraryData).toHaveBeenCalledTimes(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(libraryData).toHaveBeenCalledTimes(2);
  expect(hook.current.results[previewKey(keys[0]!)]?.state).toBe('ready');
});

it('polls only unresolved previews and retains ready results from the same viewport', async () => {
  vi.useFakeTimers();
  vi.mocked(libraryData)
    .mockResolvedValueOnce([result(keys[0]!), result(keys[1]!, 'pending')])
    .mockResolvedValueOnce([result(keys[1]!)]);
  const { result: hook } = renderHook(() => usePreviews(keys, onError));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(vi.mocked(libraryData).mock.calls[1]?.[0]).toMatchObject({ keys: [keys[1]] });
  for (const key of keys) expect(hook.current.results[previewKey(key)]?.state).toBe('ready');
});

it('shows the first 64 previews while a later batch is still loading', async () => {
  const many = Array.from({ length: 65 }, (_, i) => ({ ...keys[1]!, assetId: String(i) }));
  const { delayed, finish } = delayedBatch();
  vi.mocked(libraryData)
    .mockResolvedValueOnce(many.slice(0, 64).map((key) => result(key)))
    .mockReturnValueOnce(delayed);
  const { result: hook } = renderHook(() => usePreviews(many, onError));
  await waitFor(() => expect(Object.keys(hook.current.results)).toHaveLength(64));
  expect(hook.current.results[previewKey(many[0]!)]?.state).toBe('ready');
  await act(async () => finish([result(many[64]!)]));
  expect(Object.keys(hook.current.results)).toHaveLength(65);
  expect(onError).not.toHaveBeenCalled();
});

it('keeps overlapping previews during a partial update and ignores a superseded batch', async () => {
  const { delayed, finish } = delayedBatch();
  const replacement = { ...keys[1]!, assetId: 'new' };
  vi.mocked(libraryData)
    .mockResolvedValueOnce([result(keys[1]!)])
    .mockResolvedValueOnce([result(keys[0]!)])
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce([result(replacement)]);
  const { result: hook, rerender } = renderHook(
    (visible: ThumbnailKey[]) => usePreviews(visible, onError, true, 32),
    { initialProps: [keys[1]!] },
  );
  await waitFor(() => expect(hook.current.results[previewKey(keys[1]!)]?.state).toBe('ready'));
  rerender(keys);
  await waitFor(() => expect(Object.keys(hook.current.results)).toHaveLength(2));
  rerender([replacement]);
  await waitFor(() => expect(hook.current.results[previewKey(replacement)]?.state).toBe('ready'));
  await act(async () => finish([result(keys[1]!, 'unavailable')]));
  expect(hook.current.results).toEqual({ [previewKey(replacement)]: result(replacement) });
});

it('shows a successful batch without hiding a sibling failure or its retry', async () => {
  const { delayed, finish } = delayedBatch();
  vi.mocked(libraryData)
    .mockRejectedValueOnce(new Error('Cache busy'))
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce([result(keys[0]!)])
    .mockResolvedValueOnce([result(keys[1]!)]);
  const { result: hook } = renderHook(() => usePreviews(keys, onError, true, 32));
  await waitFor(() => expect(hook.current.error).toBe('Cache busy'));
  await act(async () => finish([result(keys[1]!)]));
  expect(hook.current.results[previewKey(keys[1]!)]?.state).toBe('ready');
  expect(hook.current.error).toBe('Cache busy');
  act(() => hook.current.retry());
  await waitFor(() => expect(Object.keys(hook.current.results)).toHaveLength(2));
  expect(hook.current.error).toBeNull();
  expect(onError).toHaveBeenCalledTimes(1);
});

it('keeps both cache lookup and work batches within64 keys and480 total', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind !== 'thumbnails') throw new Error('Unexpected request');
    expect(request.keys.length).toBeLessThanOrEqual(64);
    return request.keys.map((key) => result(key));
  });
  const many = Array.from({ length: 500 }, (_, i) => ({ ...keys[i % 2]!, assetId: String(i) }));
  const { result: hook } = renderHook(() => usePreviews(many, onError, true, 32));
  await waitFor(() => expect(Object.keys(hook.current.results)).toHaveLength(480));
  expect(libraryData).toHaveBeenCalledTimes(8);
  expect(onError).not.toHaveBeenCalled();
});

it('clears stale ready results before an explicit retry revalidates the native cache', async () => {
  vi.mocked(libraryData).mockResolvedValue([result(keys[0]!)]);
  const { result: hook } = renderHook(() => usePreviews([keys[0]!], onError));
  await waitFor(() => expect(hook.current.results[previewKey(keys[0]!)]?.state).toBe('ready'));
  vi.mocked(libraryData).mockImplementation(() => new Promise(() => {}));
  act(() => hook.current.retry());
  expect(hook.current.results).toEqual({});
  expect(hook.current.attempt).toBe(1);
});
