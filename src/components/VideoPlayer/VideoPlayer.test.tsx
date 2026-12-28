import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { library, libraryData } from '../../ipc';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { VIDEO_PLAYBACK_POLICY, type PlaybackStatus } from '../../bindings';
import { VideoPlayer } from '@/components/VideoPlayer';

vi.mock('../../ipc', () => ({
  libraryData: vi.fn(),
  library: vi.fn(),
  errorMessage: (error: Error) => error.message,
}));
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
  vi.mocked(library).mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

function openAvi() {
  const avi = { ...asset, extension: 'AVI', detectedFormat: 'AVI' };
  render(<VideoPlayer asset={avi} poster={undefined} onRetry={vi.fn()} />);
  fireEvent.error(screen.getByLabelText(avi.name));
}

it('plays indexed Motion JPEG frames, seeks and hands off sound only when requested', async () => {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({
      vlc: true,
      frames: { count: 3, fps: 2, images: ['a', 'b'], hasAudio: true },
    })
    .mockResolvedValueOnce({
      vlc: true,
      frames: { count: 3, fps: 2, images: ['c'], hasAudio: true },
    });
  vi.mocked(library).mockResolvedValue({ kind: 'done' });
  openAvi();
  const seek = await screen.findByRole('slider', { name: 'Seek video' });
  expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/jpeg;base64,a');
  expect(screen.getByText(/Use VLC for sound/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  fireEvent.change(seek, { target: { value: '2' } });
  await waitFor(() =>
    expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/jpeg;base64,c'),
  );
  expect(command).toHaveBeenLastCalledWith(
    { kind: 'avi_frames', asset_id: asset.id, revision: asset.revision, start: 2 },
    'avi_playback',
  );
  expect(library).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Play in VLC' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({
      kind: 'play_avi_in_vlc',
      asset_id: asset.id,
      revision: asset.revision,
    }),
  );
});

it('keeps an unsupported AVI retryable without offering an unavailable player', async () => {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({ vlc: false, frames: null });
  openAvi();
  expect(await screen.findByText(/Only compatible Motion JPEG/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Play in VLC' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry playback' }));
  expect(screen.getByLabelText(asset.name)).toHaveAttribute('controls');
});

it('does not try another decoder when the AVI is offline', async () => {
  command.mockResolvedValueOnce({ ...base, state: 'unavailable', message: 'Reconnect the drive.' });
  openAvi();
  expect(await screen.findByText('Reconnect the drive.')).toBeVisible();
  expect(command).toHaveBeenCalledOnce();
  expect(library).not.toHaveBeenCalled();
});

it('reports VLC launch failures and never auto-opens an unsupported codec', async () => {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({ vlc: true, frames: null });
  vi.mocked(library).mockRejectedValueOnce(new Error('Could not start VLC.'));
  openAvi();
  const button = await screen.findByRole('button', { name: 'Play in VLC' });
  expect(library).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not start VLC.');
  expect(button).toBeEnabled();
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
