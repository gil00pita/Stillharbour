import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { libraryData } from '../../ipc';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { VIDEO_PLAYBACK_POLICY, type PlaybackStatus } from '../../bindings';
import { VideoPlayer } from '@/components/VideoPlayer';

vi.mock('../../ipc', () => ({ libraryData: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: () => 'playback://cache/' }));

const asset = fixtureAsset('movie');
const base: PlaybackStatus = {
  assetId: asset.id,
  revision: asset.revision,
  jobId: null,
  state: 'can_prepare',
  message: 'Try a temporary copy.',
  policy: null,
};
const queued: PlaybackStatus = {
  ...base,
  jobId: 'job-1',
  state: 'preparing',
  message: 'Preparing…',
};
const ready: PlaybackStatus = { ...queued, state: 'ready', policy: 'compatibility-mp4-v1' };
const command = vi.mocked(libraryData);
function open() {
  const view = render(<VideoPlayer asset={asset} poster={undefined} onRetry={vi.fn()} />);
  const video = screen.getByLabelText(asset.name);
  expect(video).toHaveAttribute('src', expect.stringContaining(VIDEO_PLAYBACK_POLICY));
  expect(command).not.toHaveBeenCalled();
  fireEvent.error(video);
  return view;
}

beforeEach(() => {
  command.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each(['unavailable', 'unsupported'] as const)(
  'keeps %s originals retryable without offering preparation',
  async (state) => {
    command.mockResolvedValue({ ...base, state, message: state });
    open();
    expect(await screen.findByText(state)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Prepare playback copy' })).toBeNull();
    expect(command).toHaveBeenCalledWith(
      { kind: 'playback_status', asset_id: asset.id, revision: asset.revision },
      'playback',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry playback' }));
    expect(screen.getByLabelText(asset.name)).toHaveAttribute('controls');
  },
);

it('waits for consent, polls a bounded job and never loops when the copy fails', async () => {
  command.mockResolvedValueOnce(base).mockResolvedValueOnce(queued).mockResolvedValue(ready);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Prepare playback copy' }));
  expect(command).toHaveBeenCalledWith(
    { kind: 'prepare_playback', asset_id: asset.id, revision: asset.revision },
    'playback',
  );
  const video = await screen.findByLabelText(asset.name);
  expect(video).toHaveAttribute('src', expect.stringContaining('/compatibility-mp4-v1'));
  expect(video).toHaveAttribute('controls');
  fireEvent.error(video);
  expect(screen.getByText(/copy couldn’t be played/)).toBeVisible();
  expect(command).toHaveBeenCalledTimes(3);
});

it('can cancel from the viewer and retry after cancellation', async () => {
  command
    .mockResolvedValueOnce(queued)
    .mockResolvedValueOnce(queued)
    .mockResolvedValue({ ...queued, state: 'canceled', message: 'Playback copy canceled.' });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel preparation' }));
  await waitFor(() =>
    expect(command).toHaveBeenCalledWith({ kind: 'cancel_playback', job_id: 'job-1' }, 'playback'),
  );
  expect(await screen.findByRole('button', { name: 'Prepare playback copy' })).toBeVisible();
});

it('drops a late response after navigation', async () => {
  let resolve!: (status: PlaybackStatus) => void;
  const pending = new Promise<PlaybackStatus>((done) => {
    resolve = done;
  });
  command.mockReturnValue(pending);
  const { unmount } = open();
  unmount();
  await act(async () => {
    resolve(ready);
    await pending;
  });
  expect(command).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText(asset.name)).toBeNull();
});
