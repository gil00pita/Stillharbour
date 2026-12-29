import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { VideoSupportProvider } from '@/components/VideoSupport';
import { aviControl, library, libraryData, checkVideoSupport } from '../../ipc';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { VIDEO_PLAYBACK_POLICY, type PlaybackStatus } from '../../bindings';
import { VideoPlayer } from '@/components/VideoPlayer';

vi.mock('../../ipc', () => ({
  checkVideoSupport: vi.fn(),
  libraryData: vi.fn(),
  aviControl: vi.fn(),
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
  expect(video).toHaveAttribute('autoplay');
  expect(video).toHaveAttribute('src', expect.stringContaining(VIDEO_PLAYBACK_POLICY));
  expect(command).not.toHaveBeenCalled();
  fireEvent.error(video);
  return view;
}

beforeEach(() => {
  command.mockReset();
  vi.mocked(library).mockReset();
  vi.mocked(aviControl).mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

function openAvi() {
  const avi = { ...asset, extension: 'AVI', detectedFormat: 'AVI' };
  const view = render(<VideoPlayer asset={avi} poster={undefined} onRetry={vi.fn()} />);
  fireEvent.error(screen.getByLabelText(avi.name));
  return view;
}

it('automatically plays indexed Motion JPEG frames and seeks without a decoder', async () => {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({
      embedded: false,
      frames: { count: 3, fps: 2, images: ['a', 'b'], hasAudio: true },
    })
    .mockResolvedValueOnce({
      embedded: false,
      frames: { count: 3, fps: 2, images: ['c'], hasAudio: true },
    });
  vi.mocked(library).mockResolvedValue({ kind: 'done' });
  openAvi();
  const seek = await screen.findByRole('slider', { name: 'Seek video' });
  expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/jpeg;base64,a');
  expect(screen.getByText('Video only')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  fireEvent.click(screen.getByRole('img'));
  expect(screen.getByRole('button', { name: 'Play' })).toBeVisible();
  fireEvent.click(screen.getByRole('img'));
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
  expect(aviControl).not.toHaveBeenCalled();
});

it('keeps an unsupported AVI retryable without offering an unavailable player', async () => {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({ embedded: false, frames: null });
  openAvi();
  expect(await screen.findByText(/can’t be decoded here/)).toBeVisible();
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

function decoder() {
  command
    .mockResolvedValueOnce({ ...base, state: 'unsupported' })
    .mockResolvedValueOnce({ embedded: true, frames: null });
  return vi.mocked(aviControl);
}

it('autoplays decoded frames, handles playback controls and stops on navigation', async () => {
  const packet = new Uint32Array([3, 100, 2000, 1, 1, 0xff00ffff]).buffer;
  const control = decoder().mockResolvedValue(packet);
  const paint = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({ putImageData: paint }) as unknown as ReturnType<HTMLCanvasElement['getContext']>,
  );
  vi.stubGlobal('ImageData', class {});
  const view = openAvi();
  const pause = await screen.findByRole('button', { name: 'Pause' });
  const session = control.mock.calls[0]![0];
  expect(control).toHaveBeenCalledWith(session, {
    kind: 'start',
    asset_id: asset.id,
    revision: asset.revision,
  });
  expect(paint).toHaveBeenCalled();
  expect(screen.queryByText(/Play in VLC|another decoder/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pause video' }));
  await waitFor(() => expect(control).toHaveBeenCalledWith(session, { kind: 'pause' }));
  fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
  await waitFor(() => expect(control).toHaveBeenCalledWith(session, { kind: 'resume' }));
  fireEvent.click(pause);
  fireEvent.change(screen.getByRole('slider', { name: 'Seek video' }), { target: { value: 805 } });
  fireEvent.click(screen.getByText('Mute'));
  await waitFor(() => expect(control).toHaveBeenCalledWith(session, { kind: 'mute', muted: true }));
  expect(control).toHaveBeenCalledWith(session, { kind: 'seek', millis: 805 });
  expect(control).toHaveBeenCalledWith(session, { kind: 'pause' });
  view.unmount();
  expect(control).toHaveBeenCalledWith(session, { kind: 'stop' });
});

it('cancels a pending start without letting late frames reach the next video', async () => {
  let ready!: (bytes: ArrayBuffer) => void;
  const control = decoder()
    .mockReturnValueOnce(
      new Promise((resolve) => {
        ready = resolve;
      }),
    )
    .mockResolvedValue(new ArrayBuffer(0));
  const view = openAvi();
  await waitFor(() => expect(control).toHaveBeenCalledOnce());
  view.unmount();
  await act(async () => ready(new ArrayBuffer(0)));
  expect(control).toHaveBeenCalledTimes(2);
  expect(control.mock.calls[1]![1]).toEqual({ kind: 'stop' });
});

it('reports an unsuccessful embedded decoder without launching an external player', async () => {
  decoder().mockRejectedValue(new Error('Cannot decode this file.'));
  openAvi();
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot decode this file.');
  expect(library).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Retry playback' })).toBeEnabled();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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

it('only suggests VLC after an accessible original fails to decode', async () => {
  vi.mocked(checkVideoSupport).mockResolvedValue({
    platform: 'windows',
    vlc: true,
    decoder: 'ready',
  });
  command
    .mockResolvedValueOnce({ ...base, state: 'unavailable', message: 'Reconnect the drive.' })
    .mockResolvedValueOnce({ ...base, state: 'unsupported', message: 'Player unsupported.' });
  render(
    <VideoSupportProvider>
      <VideoPlayer asset={asset} poster={undefined} onRetry={vi.fn()} />
    </VideoSupportProvider>,
  );
  fireEvent.error(screen.getByLabelText(asset.name));
  expect(await screen.findByText('Reconnect the drive.')).toBeVisible();
  expect(checkVideoSupport).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry playback' }));
  fireEvent.error(screen.getByLabelText(asset.name));
  expect(await screen.findByText('Try Open with → VLC.')).toBeVisible();
  expect(checkVideoSupport).toHaveBeenCalledOnce();
});

it('toggles the native video on picture clicks without changing the position or affecting full screen', async () => {
  const toggle = vi.fn().mockResolvedValue(undefined);
  render(
    <VideoPlayer
      asset={asset}
      poster={undefined}
      onRetry={vi.fn()}
      fullscreen={{ active: false, pending: false, toggle }}
    />,
  );
  const video = screen.getByLabelText(asset.name) as HTMLVideoElement;
  const paused = vi.spyOn(video, 'paused', 'get').mockReturnValue(false);
  const play = vi.spyOn(video, 'play').mockResolvedValue();
  video.currentTime = 0.4;
  fireEvent.click(video, { clientX: 40, clientY: 20 });
  expect(video.pause).toHaveBeenCalledOnce();
  paused.mockReturnValue(true);
  fireEvent.click(video, { clientX: 550, clientY: 260 });
  expect(play).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  expect(toggle).toHaveBeenCalledOnce();
  expect(play).toHaveBeenCalledOnce();
  expect(video.currentTime).toBe(0.4);
});
