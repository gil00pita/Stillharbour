import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { checkVideoSupport, openImportLink } from '../../ipc';
import { VideoPlaybackHelp, VideoSupportNotice, VideoSupportProvider } from './VideoSupport';
import { unavailableCodecs, videoNotice } from './support';

vi.mock('../../ipc', () => ({ checkVideoSupport: vi.fn(), openImportLink: vi.fn() }));

const check = vi.mocked(checkVideoSupport);
const ready = { platform: 'windows', vlc: true, decoder: 'ready' } as const;

beforeEach(() => {
  check.mockReset();
  vi.mocked(openImportLink).mockReset().mockResolvedValue(false);
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function view(active = true) {
  return (
    <VideoSupportProvider>
      <VideoSupportNotice active={active} />
    </VideoSupportProvider>
  );
}

it('checks once for videos and stays quiet with all capabilities available', async () => {
  check.mockResolvedValue(ready);
  const page = render(view(false));
  expect(check).not.toHaveBeenCalled();
  page.rerender(view());
  await waitFor(() => expect(check).toHaveBeenCalledOnce());
  page.rerender(view(false));
  page.rerender(view());
  expect(check).toHaveBeenCalledOnce();
  expect(screen.queryByRole('status')).toBeNull();
  expect(openImportLink).not.toHaveBeenCalled();
});

it('only opens the official site on request and can verify a new installation', async () => {
  check
    .mockResolvedValueOnce({ platform: 'windows', vlc: false, decoder: 'missing' })
    .mockResolvedValueOnce(ready);
  render(view());
  expect(await screen.findByRole('status')).toHaveTextContent('64-bit VLC 3');
  expect(openImportLink).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Get VLC' }));
  expect(openImportLink).toHaveBeenCalledWith('https://www.videolan.org/vlc/');
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByText('Video support is ready')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Preview cache');
  expect(screen.queryByRole('button', { name: 'Get VLC' })).toBeNull();
  expect(check).toHaveBeenCalledTimes(2);
});

it('distinguishes a broken runtime from an installed player and respects dismissal', async () => {
  check.mockResolvedValue({ ...ready, decoder: 'incompatible' });
  const page = render(view());
  expect(await screen.findByRole('status')).toHaveTextContent('Repair or reinstall');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss video notification' }));
  page.rerender(view(false));
  page.rerender(view());
  expect(screen.queryByRole('status')).toBeNull();
  expect(check).toHaveBeenCalledOnce();
});

it('does not diagnose a missing installation when the check fails', async () => {
  check.mockRejectedValueOnce(new Error('BUSY'));
  render(view());
  expect(await screen.findByRole('status')).toHaveTextContent('couldn’t verify');
  expect(screen.queryByRole('button', { name: 'Get VLC' })).toBeNull();
});

it('reports unsupported direct playback separately and handles both HEVC sample entries', async () => {
  const canPlayType = (type: string) =>
    type.includes('hev1.1') ? ('maybe' as const) : ('' as const);
  expect(unavailableCodecs({ canPlayType })).toEqual(['H.264', 'AAC', '10-bit HEVC']);
  vi.mocked(HTMLMediaElement.prototype.canPlayType).mockImplementation((type) =>
    type.includes('hvc1.') || type.includes('hev1.') ? '' : 'probably',
  );
  check.mockResolvedValue(ready);
  render(view());
  expect(await screen.findByRole('status')).toHaveTextContent('HEVC');
  expect(screen.getByRole('status')).toHaveTextContent('Open with → VLC');
  expect(screen.queryByRole('button', { name: 'Get VLC' })).toBeNull();
});

it('shares the viewer check and keeps macOS guidance separate from Windows plug-ins', async () => {
  check.mockResolvedValue({ platform: 'macos', vlc: true });
  render(
    <VideoSupportProvider>
      <VideoSupportNotice active />
      <VideoPlaybackHelp />
    </VideoSupportProvider>,
  );
  expect(await screen.findByText('Try Open with → VLC.')).toBeVisible();
  expect(check).toHaveBeenCalledOnce();
  const mac = videoNotice({ native: { platform: 'macos', vlc: false }, codecs: [] });
  expect(mac.message).toContain('Applications');
  expect(mac.message).not.toContain('Program Files');
});
