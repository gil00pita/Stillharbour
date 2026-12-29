import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LibraryStatus } from '../bindings';
import { getStatus, libraryData } from '../ipc';
import { fixturePreferences } from '../library/__tests__/fixtures';
import { readSetup, saveSetup } from '../utils/setup-preferences';
import { useSetupQueue } from './use-setup-queue';
import { useFoundation } from './use-foundation';

vi.mock('../ipc', async (original) => ({
  ...(await original<typeof import('../ipc')>()),
  getStatus: vi.fn(),
  libraryData: vi.fn(),
}));

const current: LibraryStatus = {
  roots: [],
  jobs: [
    {
      id: 'generated-job',
      rootId: 'generated-root',
      state: 'running',
      discovered: 1,
      indexed: 0,
      skipped: 0,
      errors: 0,
      message: 'Reading originals',
      startedAt: 'fixture',
    },
  ],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const finished: LibraryStatus = {
  ...current,
  revision: '2',
  jobs: [{ ...current.jobs[0]!, state: 'completed' }],
};

function pendingStatus() {
  let resolve!: (value: LibraryStatus) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<LibraryStatus>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(getStatus).mockReset().mockResolvedValue({
    name: 'Stillharbour',
    version: 'fixture',
    milestone: 'M1',
    sqliteVersion: 'fixture',
    catalogId: 'fixture',
    catalogSchema: 2,
    originalMutationsEnabled: false,
  });
  vi.mocked(libraryData).mockReset().mockResolvedValue(current);
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.removeItem('stillharbour.setup.v1.fixture');
});

it('holds both first-run scans through offline and busy states and reports rejected admission', async () => {
  saveSetup('fixture', { ...readSetup('fixture'), pending: ['duplicates', 'faces'] });
  const root = {
    id: 'generated-root',
    label: 'Generated',
    displayPath: '/generated',
    mode: 'referenced' as const,
    isBase: true,
    availability: 'online',
    filter: fixturePreferences().scanFilter,
    lastScan: null,
    fileCount: 2,
  };
  vi.mocked(libraryData).mockResolvedValue({
    ...finished,
    roots: [{ ...root, availability: 'offline' }],
  });
  const { result } = renderHook(() => {
    const app = useFoundation();
    return { app, queue: useSetupQueue(app) };
  });
  await act(async () => {});
  expect(result.current.queue.faceReady).toBe(false);
  vi.mocked(libraryData).mockResolvedValue({ ...current, roots: [root] });
  await act(() => result.current.app.refresh());
  expect(result.current.queue.faceReady).toBe(false);
  expect(result.current.queue.count).toBe(2);
  expect(libraryData).toHaveBeenCalledTimes(2);
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ ...finished, roots: [root] })
    .mockRejectedValueOnce(new Error('Inspection unavailable'));
  await act(() => result.current.app.refresh());
  expect(result.current.queue.faceReady).toBe(true);
  expect(result.current.app.error).toBe('Inspection unavailable');
  expect(readSetup('fixture').pending).toEqual(['faces']);
});

it('does not resurrect a finished job when an older poll returns after cancellation refresh', async () => {
  const { result } = renderHook(useFoundation);
  await act(async () => {});
  const stale = pendingStatus();
  vi.mocked(libraryData).mockReturnValueOnce(stale.promise);
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  vi.mocked(libraryData).mockResolvedValueOnce(finished);
  await act(() => result.current.refresh());
  expect(result.current.status).toEqual(finished);
  await act(async () => stale.resolve(current));
  expect(result.current.status).toEqual(finished);
});

it('keeps the newest refresh when concurrent job actions return in reverse order', async () => {
  const { result } = renderHook(useFoundation);
  await act(async () => {});
  const stale = pendingStatus();
  vi.mocked(libraryData).mockReturnValueOnce(stale.promise).mockResolvedValueOnce(finished);
  let older: Promise<void>;
  await act(async () => {
    older = result.current.refresh();
    await result.current.refresh();
  });
  await act(async () => {
    stale.resolve(current);
    await older;
  });
  expect(result.current.status).toEqual(finished);
});

it('ignores a superseded polling error and continues polling', async () => {
  const { result } = renderHook(useFoundation);
  await act(async () => {});
  const stale = pendingStatus();
  vi.mocked(libraryData).mockReturnValueOnce(stale.promise);
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  vi.mocked(libraryData).mockResolvedValue(finished);
  await act(() => result.current.refresh());
  await act(async () => stale.reject(new Error('Old status failure')));
  expect(result.current.error).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  expect(result.current.status).toEqual(finished);
  expect(libraryData).toHaveBeenCalledTimes(4);
});
