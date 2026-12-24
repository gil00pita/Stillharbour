import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import type { LibraryStatus } from '../../bindings';
import { library } from '../../ipc';
import { ThumbnailJobAction } from '@/components/ThumbnailJobAction';
import { defaultFilter } from '../../library/model';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  library: vi.fn(),
}));
const status: LibraryStatus = {
  roots: [],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const refresh = vi.fn<() => Promise<void>>();
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(library).mockReset().mockResolvedValue({ kind: 'done' });
  refresh.mockReset().mockResolvedValue();
});
it('starts a separate thumbnail job for a selected saved library', async () => {
  render(
    <ThumbnailJobAction
      disabled={false}
      status={{
        ...status,
        roots: [
          {
            id: 'fixture-root',
            label: 'Generated library',
            displayPath: '/generated',
            mode: 'referenced',
            isBase: true,
            availability: 'online',
            filter: defaultFilter,
            lastScan: null,
            fileCount: 40,
          },
        ],
        jobs: [],
      }}
      onRefresh={refresh}
    />,
  );

  act(() => screen.getByRole('button', { name: 'Generate Thumbnails' }).focus());
  fireEvent.keyDown(screen.getByRole('button', { name: 'Generate Thumbnails' }), {
    key: 'ArrowDown',
  });
  expect(library).not.toHaveBeenCalled();
  const item = await screen.findByRole('menuitem', { name: 'Generated library' });
  await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Enter' });
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'generate_thumbnails', root_id: 'fixture-root' }),
  );
  expect(refresh).toHaveBeenCalledOnce();
});
it('chooses the requested library, excludes offline actions, blocks duplicate starts and retains native errors', async () => {
  const root = {
    id: 'first',
    label: 'First library',
    displayPath: '/generated/first',
    mode: 'referenced' as const,
    isBase: true,
    availability: 'online' as const,
    filter: defaultFilter,
    lastScan: null,
    fileCount: 1,
  };
  let rejectStart: (error: Error) => void = () => {
    throw new Error('No pending request');
  };
  vi.mocked(library).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectStart = reject;
      }),
  );
  render(
    <ThumbnailJobAction
      disabled={false}
      status={{
        ...status,
        roots: [
          root,
          { ...root, id: 'offline', label: 'Offline library', availability: 'offline' },
          { ...root, id: 'second', label: 'Second library' },
        ],
      }}
      onRefresh={refresh}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'Generate Thumbnails' });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const offline = await screen.findByRole('menuitem', { name: 'Offline library (offline)' });
  expect(offline).toHaveAttribute('aria-disabled', 'true');
  expect(library).not.toHaveBeenCalled();
  const menu = screen.getByRole('menu');
  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: 'First library' })).toHaveAttribute(
      'data-highlighted',
    ),
  );
  fireEvent.keyDown(menu, { key: 'End' });
  const selected = screen.getByRole('menuitem', { name: 'Second library' });
  await waitFor(() => expect(selected).toHaveAttribute('data-highlighted'));
  fireEvent.keyDown(menu, { key: 'Enter' });
  await waitFor(() =>
    expect(library).toHaveBeenCalledExactlyOnceWith({
      kind: 'generate_thumbnails',
      root_id: 'second',
    }),
  );
  expect(trigger).toBeDisabled();
  fireEvent.click(trigger);
  expect(library).toHaveBeenCalledTimes(1);
  act(() => rejectStart(new Error('Library is no longer accessible.')));
  expect(await screen.findByRole('alert')).toHaveTextContent('Library is no longer accessible.');
  expect(refresh).not.toHaveBeenCalled();
  expect(trigger).toBeEnabled();
});
