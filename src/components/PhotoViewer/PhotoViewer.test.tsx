import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AssetDetail, LibraryRoot, LibraryStatus, NamedFace } from '../../bindings';
import { library, libraryData } from '../../ipc';
import { PhotoViewer } from '@/components/PhotoViewer';
import { defaultFilter, defaultQuery } from '../../library/model';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { placeFaceNames } from './face-name-layout';
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
  library: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (_path: string, scheme: string) => `${scheme}://cache/`,
}));
const a = fixtureAsset('a');
const b = fixtureAsset('b');
const c = fixtureAsset('c');
// These spies use the 2D overload, independent of WebGPU declarations.
const canvas2d: { getContext(type: '2d'): CanvasRenderingContext2D | null } =
  HTMLCanvasElement.prototype;
const root: LibraryRoot = {
  id: 'generated-root',
  label: 'Generated library',
  displayPath: 'Generated fixture',
  mode: 'referenced',
  isBase: true,
  availability: 'online',
  filter: defaultFilter,
  lastScan: null,
  fileCount: 3,
};
const status: LibraryStatus = {
  roots: [root],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
afterEach(async () => {
  // Flush jsdom's pending render frame before discarding the fake clock.
  // Otherwise later menu exits can wait forever for requestAnimationFrame.
  if (vi.isFakeTimers()) await act(async () => vi.runOnlyPendingTimersAsync());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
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
  vi.mocked(library).mockReset().mockResolvedValue({ kind: 'done' });
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'viewer_fullscreen') return !request.enabled;
      if (request.kind === 'viewer_action' && request.action === 'recognize_text')
        return 'A generated line of text';
      if (request.kind === 'viewer_action' && request.action === 'preview_png') return 'aW1hZ2U=';
      if (request.kind === 'thumbnails')
        return request.keys.map((key) => ({ ...key, state: 'ready', error: null }));
      if (request.kind === 'neighbors')
        return request.asset_id === 'a'
          ? { previous: null, next: b }
          : request.asset_id === 'b'
            ? { previous: a, next: c }
            : { previous: b, next: null };
      if (request.kind === 'detail')
        return { asset: request.asset_id === 'a' ? a : b, root, companions: [], rawMetadata: null };
      throw new Error('Unexpected request');
    });
});
function props() {
  return {
    initial: a,
    pageAssets: [a, b],
    query: { ...defaultQuery, name: 'Generated' },
    status,
    onClose: vi.fn(),
    onAnnotate: vi.fn(),
    onRotated: vi.fn().mockResolvedValue(undefined),
    onError: vi.fn(),
  };
}

const tagged = { ...a, tags: ['Sam', '李', 'Holiday'] };
const namedFaces: NamedFace[] = [
  { name: 'Sam', region: [0.125, 0.25, 0.25, 0.25] },
  { name: '李', region: [0.625, 0.25, 0.25, 0.25] },
];
const taggedDetail: AssetDetail = {
  asset: tagged,
  namedFaces,
  root,
  companions: [],
  rawMetadata: null,
};

function mockDetail(read: () => Promise<AssetDetail>) {
  const original = vi.mocked(libraryData).getMockImplementation()!;
  vi.mocked(libraryData).mockImplementation(async (request, kind) =>
    request.kind === 'detail' ? read() : original(request, kind),
  );
}

it('shows confirmed names on a loaded preview and original, and shares the read with Info', async () => {
  const read = vi.fn(async () => taggedDetail);
  mockDetail(read);
  const { container } = render(<PhotoViewer {...props()} initial={tagged} />);
  const labels = () => screen.queryByRole('list', { name: 'Recognized faces' });
  await waitFor(() => expect(container.querySelector('.viewer-rendition-high')).toBeTruthy());
  expect(labels()).toBeNull();
  fireEvent.load(container.querySelector('.viewer-rendition-high')!);
  const list = await screen.findByRole('list', { name: 'Recognized faces' });
  expect(
    within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Sam', '李']);
  expect(list).toHaveStyle({ pointerEvents: 'none' });
  fireEvent.load(container.querySelector('.original-image')!);
  expect(labels()).toHaveTextContent('Sam');
  expect(labels()?.closest('.original-fallback')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Info' }));
  expect(await screen.findByRole('button', { name: 'Show face positions' })).toBeVisible();
  expect(read).toHaveBeenCalledOnce();
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'viewer_action' }),
    expect.anything(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(labels()).toBeNull();
});

it('toggles labels for this viewing session from More options without changing the tags', async () => {
  const read = vi.fn(async () => taggedDetail);
  mockDetail(read);
  const callbacks = props();
  const { container } = render(<PhotoViewer {...callbacks} initial={tagged} />);
  fireEvent.load(container.querySelector('.original-image')!);
  await screen.findByText('Sam');
  async function toggle(name: string) {
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    const item = await screen.findByRole('menuitem', { name });
    fireEvent.click(item);
    await waitFor(() => expect(item).not.toBeInTheDocument());
  }
  await toggle('Hide face names');
  expect(screen.queryByText('Sam')).toBeNull();
  await toggle('Show face names');
  expect(screen.getByText('Sam')).toBeVisible();
  expect(read).toHaveBeenCalledOnce();
  expect(callbacks.onAnnotate).not.toHaveBeenCalled();
});

it('rejects a late face response after navigating to an untagged photo', async () => {
  let resolve!: (detail: AssetDetail) => void;
  const read = vi.fn(
    () =>
      new Promise<AssetDetail>((done) => {
        resolve = done;
      }),
  );
  mockDetail(read);
  const { container } = render(<PhotoViewer {...props()} initial={tagged} />);
  const next = screen.getByRole('button', { name: 'Next photo' });
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  fireEvent.load(container.querySelector('.original-image')!);
  await act(async () => resolve(taggedDetail));
  expect(read).toHaveBeenCalledOnce();
  expect(screen.queryByRole('list', { name: 'Recognized faces' })).toBeNull();
});

it('hides outdated positions on refresh and never infers faces from ordinary tags', async () => {
  const read = vi
    .fn<() => Promise<AssetDetail>>()
    .mockResolvedValueOnce(taggedDetail)
    .mockResolvedValueOnce({ ...taggedDetail, asset: { ...tagged, revision: 'another-source' } })
    .mockResolvedValueOnce({
      ...taggedDetail,
      asset: { ...tagged, rotation: { turns: 1, version: 1, sourceChanged: false } },
    })
    .mockResolvedValueOnce({ ...taggedDetail, namedFaces: [] });
  mockDetail(read);
  const callbacks = props();
  const page = (revision: string) => (
    <PhotoViewer {...callbacks} initial={tagged} status={{ ...status, revision }} />
  );
  const { container, rerender } = render(page('1'));
  fireEvent.load(container.querySelector('.original-image')!);
  await screen.findByText('Sam');
  for (const revision of ['2', '3', '4']) {
    await act(async () => rerender(page(revision)));
    expect(screen.queryByRole('list', { name: 'Recognized faces' })).toBeNull();
  }
  expect(read).toHaveBeenCalledTimes(4);
});

it('drops face labels on a failed refresh, keeps Info mounted and lets the user retry', async () => {
  const read = vi
    .fn<() => Promise<AssetDetail>>()
    .mockResolvedValueOnce(taggedDetail)
    .mockRejectedValueOnce(new Error('Catalog busy'))
    .mockResolvedValueOnce(taggedDetail);
  mockDetail(read);
  const callbacks = props();
  const page = (revision: string) => (
    <PhotoViewer {...callbacks} initial={tagged} status={{ ...status, revision }} />
  );
  const { container, rerender } = render(page('1'));
  fireEvent.load(container.querySelector('.original-image')!);
  await screen.findByRole('list', { name: 'Recognized faces' });
  fireEvent.click(screen.getByRole('button', { name: 'Info' }));
  const rating = screen.getByRole('combobox', { name: 'Rating' });
  rerender(page('2'));
  expect(await screen.findByText('Photo details couldn’t be refreshed.')).toBeVisible();
  expect(screen.queryByText('Sam')).toBeNull();
  expect(screen.getByRole('combobox', { name: 'Rating' })).toBe(rating);
  fireEvent.click(screen.getByRole('button', { name: 'Retry details' }));
  expect(await screen.findByRole('list', { name: 'Recognized faces' })).toHaveTextContent('Sam');
  expect(screen.queryByText('Catalog busy')).toBeNull();
});

it('projects centred square positions onto wide, zoomed and rotated photo frames', () => {
  const label = { region: namedFaces[0]!.region, width: 60, height: 24 };
  expect(placeFaceNames(800, 400, [label])[0]).toMatchObject({ left: 170, top: 208, above: false });
  expect(placeFaceNames(1600, 800, [label])[0]).toMatchObject({
    left: 370,
    top: 408,
    above: false,
  });
  expect(
    placeFaceNames(400, 800, [{ ...label, region: [0.5, 0.125, 0.25, 0.25] }])[0],
  ).toMatchObject({ left: 270, top: 308, above: false });
});

it('keeps names inside the frame and separates adjacent faces', () => {
  const size = { width: 90, height: 24 };
  const [left, right, bottom] = placeFaceNames(300, 300, [
    { ...size, region: [0, 0.3, 0.1, 0.2] },
    { ...size, region: [0.15, 0.3, 0.1, 0.2] },
    { ...size, region: [0.9, 0.8, 0.1, 0.2] },
  ]);
  expect(left).toMatchObject({ left: 0, top: 158, pointer: 15 });
  expect(right!.top + size.height).toBeLessThan(left!.top);
  expect(bottom).toMatchObject({ left: 210, top: 208, above: true });
});

it('offers the share modal and blocks the WebView menu that exposes media addresses', () => {
  render(<PhotoViewer {...props()} catalogId="viewer-share" />);
  expect(fireEvent.contextMenu(screen.getByRole('dialog', { name: 'Photo viewer' }))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Share photo' }));
  expect(screen.getByRole('dialog', { name: 'Before you share' })).toBeVisible();
});

it('opens the sharing warning from the viewer without invoking the system share sheet', async () => {
  const callbacks = props();
  render(<PhotoViewer {...callbacks} catalogId="viewer-test" />);
  fireEvent.click(screen.getByRole('button', { name: 'More options' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Share link' }));
  await waitFor(() =>
    expect(screen.queryByRole('menuitem', { name: 'Share link' })).not.toBeInTheDocument(),
  );
  const cancel = await screen.findByRole('button', { name: 'Cancel' });
  expect(screen.getByRole('dialog', { name: 'Before you share' })).toBeVisible();
  fireEvent.click(cancel);
  expect(callbacks.onClose).not.toHaveBeenCalled();
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'share_prepare' }),
    expect.anything(),
  );
});

it('leaves seeking to the player and releases its stream when navigating to a photo', async () => {
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  const movie = { ...a, extension: 'MP4', detectedFormat: 'mp4', name: 'Clip.mp4' };
  const callbacks = props();
  const { container } = render(
    <PhotoViewer {...callbacks} initial={movie} pageAssets={[movie, b]} />,
  );
  const player = screen.getByLabelText(movie.name);
  expect(player).toHaveAttribute('controls');
  expect(player).toHaveAttribute('autoplay');
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  const exit = await screen.findByRole('button', { name: 'Exit full screen' });
  expect(exit.closest('.video-preview')).toBeTruthy();
  fireEvent.keyDown(exit, { key: 'Escape' });
  await screen.findByRole('button', { name: 'Full screen' });
  expect(screen.getByLabelText(movie.name)).toBe(player);
  expect(player).toHaveAttribute(
    'src',
    expect.stringContaining(`playback://cache/${a.id}/${a.revision}/`),
  );
  expect(screen.queryByLabelText('Preview zoom')).toBeNull();
  expect(container.querySelector('.original-image')).toBeNull();
  const next = screen.getByRole('button', { name: 'Next photo' });
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.keyDown(player, { key: 'ArrowRight' });
  expect(screen.getByLabelText(movie.name)).toBe(player);
  fireEvent.click(screen.getByRole('button', { name: 'Filmstrip' }));
  expect(screen.getByLabelText(movie.name)).toBe(player);
  expect(pause).not.toHaveBeenCalled();
  fireEvent.click(next);
  expect(player).not.toHaveAttribute('src');
  expect(pause).toHaveBeenCalled();
  expect(load).toHaveBeenCalled();
  expect(screen.getByLabelText('Preview zoom')).toBeVisible();
});

it('only opens VLC on request and pauses the current video on success', async () => {
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  const movie = { ...a, extension: 'mp4', detectedFormat: 'mp4', name: 'Clip.mp4' };
  render(<PhotoViewer {...props()} initial={movie} />);
  const openVlc = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open with' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'VLC' }));
  };
  expect(library).not.toHaveBeenCalled();
  vi.mocked(library).mockRejectedValueOnce(new Error('VLC wasn’t found.'));
  await openVlc();
  expect(await screen.findByText(/VLC wasn’t found/)).toBeVisible();
  expect(pause).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'VLC' })).toBeNull());
  await openVlc();
  await waitFor(() => expect(library).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(pause).toHaveBeenCalledOnce());
  expect(library).toHaveBeenLastCalledWith({
    kind: 'open_video_in_vlc',
    asset_id: movie.id,
    revision: movie.revision,
  });
});

it('keeps the poster and offers retry when a video cannot play', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  const movie = { ...a, extension: 'avi', detectedFormat: 'avi', name: 'Clip.avi' };
  const callbacks = props();
  const { container, unmount } = render(<PhotoViewer {...callbacks} initial={movie} />);
  const player = screen.getByLabelText(movie.name);
  await waitFor(() => expect(player).toHaveAttribute('poster', expect.stringContaining('/512/')));
  fireEvent.error(player);
  expect(screen.getByText(/Can’t play this video/)).toBeVisible();
  expect(container.querySelector('.video-preview img')).toHaveAttribute(
    'src',
    expect.stringContaining('thumbnail://cache/'),
  );
  expect(screen.queryByText(/Cached preview failed/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry playback' }));
  expect(screen.getByLabelText(movie.name)).toHaveAttribute('controls');
  fireEvent.keyDown(screen.getByLabelText(movie.name), { key: 'Escape' });
  expect(callbacks.onClose).toHaveBeenCalledOnce();
  unmount();
});

it('opens an immersive read-only preview and navigates beyond the initial gallery page in the same filtered query', async () => {
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  expect(screen.getByRole('dialog', { name: 'Photo viewer' })).toBeVisible();
  expect(screen.queryByText(/not a full-resolution original/)).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(screen.getByRole('heading', { name: b.name })).toBeVisible();
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'neighbors',
        asset_id: 'b',
        query: expect.objectContaining({ name: 'Generated' }),
      }),
      'neighbors',
    ),
  );
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(screen.getByRole('heading', { name: c.name })).toBeVisible();
});
it('provides zoom, optional filmstrip, information panel and an explicit return to gallery', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  expect(screen.queryByRole('navigation', { name: 'Nearby photos' })).not.toBeInTheDocument();
  expect(screen.queryByRole('complementary', { name: 'Photo details' })).not.toBeInTheDocument();
  const controls = screen.getByRole('group', { name: 'Photo controls' });
  expect(controls).toHaveTextContent('JPEG');
  expect(controls).toHaveTextContent('600 × 400');
  expect(screen.queryByRole('button', { name: 'Photo minimap' })).not.toBeInTheDocument();
  for (const name of [
    'Zoom out',
    'Zoom in',
    'Fit image',
    'Rotate left',
    'Rotate right',
    'Favorite photo',
    'Info',
    'Filmstrip',
  ]) {
    const button = screen.getByRole('button', { name });
    expect(controls).toContainElement(button);
    expect(button).toHaveAttribute('title');
    expect(button.textContent).toBe('');
  }
  const zoom = screen.getByRole('slider', { name: 'Preview zoom' });
  await waitFor(() => expect(zoom).toBeEnabled());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  fireEvent.change(zoom, { target: { value: '3' } });
  expect(zoom).toHaveAttribute('aria-valuetext', '200%');
  expect(controls).toHaveTextContent('200%');
  fireEvent.click(screen.getByRole('button', { name: 'Fit image' }));
  expect(zoom).toHaveValue('0');
  expect(screen.queryByRole('button', { name: 'Photo minimap' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Filmstrip' }));
  expect(screen.getByRole('navigation', { name: 'Nearby photos' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Info' }));
  expect(await screen.findByRole('heading', { name: 'Photo details' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Close photo viewer' }));
  expect(callbacks.onClose).toHaveBeenCalledOnce();
});
it('reveals the current thumbnail when the filmstrip no longer fits beside Info', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe(element: Element) {
        if (element.classList.contains('viewer-filmstrip')) callbacks.push(this.callback);
      }
      disconnect() {}
    },
  );
  render(<PhotoViewer {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Filmstrip' }));
  const strip = screen.getByRole('navigation', { name: 'Nearby photos' });
  const active = strip.querySelector<HTMLElement>('[aria-current="true"]')!;
  vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 0, 420, 84));
  vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(new DOMRect(610, 10, 64, 64));
  expect(callbacks).toHaveLength(1);
  callbacks[0]!([], new ResizeObserver(() => {}));
  expect(strip.scrollLeft).toBe(232);
});

it('advances the current query every four seconds and cancels playback on pause', async () => {
  render(<PhotoViewer {...props()} />);
  const play = screen.getByRole('button', { name: 'Play slideshow' });
  await waitFor(() => expect(play).toBeEnabled());
  vi.useFakeTimers();
  fireEvent.click(play);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4000);
  });
  expect(screen.getByRole('heading', { name: b.name })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Pause slideshow' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(8000);
  });
  expect(screen.getByRole('heading', { name: b.name })).toBeVisible();
});

it('briefly explains Escape on each full screen entry without taking focus', async () => {
  render(<PhotoViewer {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Info' }));
  await screen.findByRole('heading', { name: 'Photo details' });
  const hint = 'Press Esc to exit full screen';
  const toggle = screen.getByRole('button', { name: 'Full screen' });
  expect(screen.queryByText(hint)).toBeNull();
  vi.useFakeTimers();
  await act(async () => fireEvent.click(toggle));
  expect(screen.getByText(hint)).toHaveAttribute('role', 'status');
  expect(toggle).toHaveFocus();
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  expect(screen.queryByText(hint)).toBeNull();
  expect(toggle).toHaveAccessibleName('Exit full screen');
  await act(async () => fireEvent.keyDown(toggle, { key: 'Escape' }));
  expect(toggle).toHaveAccessibleName('Full screen');
  expect(screen.getByRole('heading', { name: 'Photo details' })).toBeVisible();
  await act(async () => fireEvent.click(toggle));
  expect(screen.getByText(hint)).toBeVisible();
  await act(async () => fireEvent.click(toggle));
  expect(screen.queryByText(hint)).toBeNull();
});

it('omits the Escape hint when the window cannot enter full screen', async () => {
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  const toggle = screen.getByRole('button', { name: 'Full screen' });
  const error = new Error('Window unavailable');
  vi.mocked(libraryData).mockRejectedValueOnce(error);
  fireEvent.click(toggle);
  await waitFor(() => expect(callbacks.onError).toHaveBeenCalledWith(error));
  expect(toggle).toHaveAccessibleName('Full screen');
  expect(screen.queryByText('Press Esc to exit full screen')).toBeNull();
});

it('restores the previous window state on Escape and when the viewer unmounts', async () => {
  const callbacks = props();
  const { unmount } = render(<PhotoViewer {...callbacks} />);
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  await screen.findByRole('button', { name: 'Exit full screen' });
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await screen.findByRole('button', { name: 'Full screen' });
  expect(callbacks.onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  await screen.findByRole('button', { name: 'Exit full screen' });
  unmount();
  expect(
    vi
      .mocked(libraryData)
      .mock.calls.flatMap(([req]) => (req.kind === 'viewer_fullscreen' ? [req.enabled] : [])),
  ).toEqual([true, false, true, false]);
});

it('shows local OCR in place of metadata and clears recognized text on navigation', async () => {
  render(<PhotoViewer {...props()} />);
  const recognize = screen.getByRole('button', { name: 'Recognize text' });
  await waitFor(() => expect(recognize).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Info' }));
  expect(await screen.findByRole('heading', { name: 'Photo details' })).toBeVisible();
  fireEvent.click(recognize);
  expect(await screen.findByText('A generated line of text')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Photo details' })).toBeNull();
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'viewer_action',
      action: 'recognize_text',
      key: { assetId: a.id, revision: a.revision, edge: 2048 },
      rotation_version: 0,
    },
    'viewer_text',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(screen.queryByText('A generated line of text')).toBeNull();
});

it.each([/More options/, /Open with/, /Zoom level/])(
  'keeps viewer shortcuts out of %s while focus is moving to the menu',
  async (name) => {
    const callbacks = props();
    render(<PhotoViewer {...callbacks} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled());
    const trigger = screen.getByRole('button', { name });
    await waitFor(() => expect(trigger).toBeEnabled());
    // Hold the frame that normally positions the portal and moves focus to it.
    vi.stubGlobal('requestAnimationFrame', () => 1);
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
    expect(trigger).toHaveFocus();
    fireEvent.keyDown(trigger, { key: 'ArrowRight' });
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(callbacks.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: a.name })).toBeVisible();
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(callbacks.onClose).toHaveBeenCalledOnce();
  },
);

it('shows the selected zoom percentage and refits from the dropdown', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<PhotoViewer {...props()} />);
  const level = screen.getByRole('button', { name: 'Zoom level, 100%' });
  await waitFor(() => expect(level).toBeEnabled());
  fireEvent.click(level);
  const preset = await screen.findByRole('menuitem', { name: '150%' });
  fireEvent.click(preset);
  expect(level).toHaveTextContent('150%');
  await waitFor(() => expect(preset).not.toBeInTheDocument());
  fireEvent.click(level);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fit to canvas' }));
  expect(level).toHaveTextContent('100%');
});

it('offers the preview actions and copies the original catalog name or displayed path only on demand', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText }, platform: 'Win32' });
  render(
    <PhotoViewer
      {...props()}
      status={{ ...status, roots: [{ ...root, displayPath: 'D:\\Photos' }] }}
    />,
  );
  const menu = screen.getByRole('button', { name: 'More options' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recognize text' })).toBeEnabled());
  fireEvent.click(menu);
  expect(await screen.findByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-disabled');
  for (const name of [
    'Print',
    'Share image file',
    'Edit Image',
    'Set as…',
    'Copy file name',
    'Copy file path',
  ]) {
    expect(screen.getByRole('menuitem', { name })).toBeVisible();
  }
  const copyName = screen.getByRole('menuitem', { name: 'Copy file name' });
  fireEvent.click(copyName);
  expect(await screen.findByText('File name copied.')).toBeVisible();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(a.name);
  // Wait for the exiting portal to unmount before querying the reopened menu.
  await waitFor(() => expect(copyName).not.toBeInTheDocument());
  fireEvent.click(menu);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy file path' }));
  expect(await screen.findByText('File path copied.')).toBeVisible();
  expect(writeText).toHaveBeenCalledTimes(2);
  expect(writeText).toHaveBeenLastCalledWith('D:\\Photos\\a.jpg');
  expect(library).not.toHaveBeenCalled();
});

it('offers the two system picture targets and reports native rejection without touching the original', async () => {
  vi.mocked(library).mockRejectedValueOnce(new Error('Device does not permit changes.'));
  render(<PhotoViewer {...props()} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recognize text' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'More options' }));
  const setAs = await screen.findByRole('menuitem', { name: 'Set as…' });
  fireEvent.click(setAs);
  const background = await screen.findByRole('menuitem', { name: 'Background' });
  expect(screen.getByRole('menuitem', { name: 'Lock screen' })).toBeVisible();
  fireEvent.click(background);
  expect(await screen.findByRole('alert')).toHaveTextContent('Device does not permit changes.');
  expect(library).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'viewer_action', action: 'set_background' }),
  );
});

it('prints only the rotated preview and removes its print layer afterwards', async () => {
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        return Object.assign(document.createElement('img'), { decode: async () => {} });
      }
    },
  );
  let printed: string | null | undefined;
  const print = vi.spyOn(window, 'print').mockImplementation(() => {
    printed = document.querySelector('body > .viewer-print')?.getAttribute('src');
    window.dispatchEvent(new Event('afterprint'));
  });
  render(
    <PhotoViewer
      {...props()}
      initial={{ ...a, rotation: { turns: 1, version: 2, sourceChanged: false } }}
    />,
  );
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recognize text' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'More options' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Print' }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  expect(libraryData).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'viewer_action', action: 'preview_png', rotation_version: 2 }),
    'viewer_png',
  );
  expect(printed).toBe('data:image/png;base64,aW1hZ2U=');
  expect(document.querySelector('.viewer-print')).toBeNull();
});

it('shares the generated PNG through a supported system share sheet', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true, platform: 'Win32' });
  render(<PhotoViewer {...props()} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recognize text' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'More options' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Share image file' }));
  await waitFor(() => expect(share).toHaveBeenCalledOnce());
  expect(share.mock.calls[0]?.[0].files[0]).toMatchObject({
    name: 'Stillharbour-preview.png',
    type: 'image/png',
  });
});

it('sends only a revisioned key and the selected external action to the backend', async () => {
  render(<PhotoViewer {...props()} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Recognize text' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Open with' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Default app' }));
  expect(library).toHaveBeenCalledWith({
    kind: 'viewer_action',
    action: 'open_default',
    key: { assetId: a.id, revision: a.revision, edge: 2048 },
    rotation_version: 0,
  });
});

it('saves each turn for the active revision, refits and keeps the minimap aligned', async () => {
  const originalRequest = vi.mocked(libraryData).getMockImplementation()!;
  let turns = 0;
  let version = 0;
  vi.mocked(libraryData).mockImplementation(async (request, kind) => {
    if (request.kind !== 'catalog_metadata' || request.request.kind !== 'rotate_photo')
      return originalRequest(request, kind);
    expect(request.request.asset_id).toBe(a.id);
    expect(request.request.expected_revision).toBe(a.revision);
    expect(request.request.expected_version).toBe(version);
    turns = (turns + (request.request.direction === 'right' ? 1 : 3)) % 4;
    return { kind: 'rotation', data: { turns, version: ++version, sourceChanged: false } };
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
  const rotate = vi.fn();
  vi.spyOn(canvas2d, 'getContext').mockReturnValue({
    translate: vi.fn(),
    rotate,
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  const left = screen.getByRole('button', { name: 'Rotate left' });
  const right = screen.getByRole('button', { name: 'Rotate right' });
  const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Preview zoom' });
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  await waitFor(() => expect(left).toBeEnabled());
  const frame = viewport.querySelector('.viewer-image-frame')!;
  const preview = viewport.querySelector('.viewer-rendition-high')!;
  Object.defineProperties(preview, {
    complete: { value: true },
    naturalWidth: { value: 400 },
    naturalHeight: { value: 200 },
  });
  fireEvent.load(preview);
  fireEvent.click(left);
  expect(right).toBeDisabled();
  await waitFor(() => expect(callbacks.onRotated).toHaveBeenCalledTimes(1));
  expect(frame).toHaveStyle({ width: '300px', height: '600px' });
  expect(getComputedStyle(preview).transform).toContain('rotate(270deg)');
  const original = viewport.querySelector('.original-image')!;
  Object.defineProperties(original, {
    complete: { value: true },
    naturalWidth: { value: 1600 },
    naturalHeight: { value: 800 },
  });
  fireEvent.load(original);
  expect(getComputedStyle(original).transform).toContain('rotate(270deg)');
  fireEvent.change(slider, { target: { value: slider.max } });
  expect(frame).toHaveStyle({ width: '6400px', height: '12800px' });
  expect(rotate).toHaveBeenCalledWith((3 * Math.PI) / 2);
  const map = screen.getByRole('button', { name: 'Photo minimap' }).querySelector('canvas')!;
  expect([map.width, map.height]).toEqual([160, 320]);
  fireEvent.click(right);
  await waitFor(() => expect(callbacks.onRotated).toHaveBeenCalledTimes(2));
  expect(slider).toHaveValue('0');
  expect(frame).toHaveStyle({ width: '800px', height: '400px' });
  expect(getComputedStyle(original).transform).toContain('rotate(0deg)');
  fireEvent.click(right);
  await waitFor(() => expect(callbacks.onRotated).toHaveBeenCalledTimes(3));
  expect(getComputedStyle(original).transform).toContain('rotate(90deg)');
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(getComputedStyle(document.querySelector('.original-image')!).transform).toContain(
    'rotate(0deg)',
  );
  expect(callbacks.onAnnotate).not.toHaveBeenCalled();
});
it('reopens a saved managed photo rotation and retains it if the catalog refuses a stale save', async () => {
  const callbacks = props();
  render(
    <PhotoViewer
      {...callbacks}
      initial={{ ...a, rotation: { version: 2, turns: 2, sourceChanged: false } }}
      status={{ ...status, roots: [{ ...root, mode: 'managed' }] }}
    />,
  );
  const right = screen.getByRole('button', { name: 'Rotate right' });
  await waitFor(() => expect(right).toBeEnabled());
  expect(screen.getByText(/File editing is disabled/)).toBeVisible();
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Catalog metadata changed'));
  fireEvent.click(right);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not confirm rotation. Catalog metadata changed',
  );
  expect(getComputedStyle(document.querySelector('.original-image')!).transform).toContain(
    'rotate(180deg)',
  );
  expect(right).toBeEnabled();
  expect(callbacks.onRotated).not.toHaveBeenCalled();
});
it('zooms only over the photo by default and leaves scrolling to the viewer in Scroll mode', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  const callbacks = props();
  const view = render(<PhotoViewer {...callbacks} />);
  const slider = screen.getByRole('slider', { name: 'Preview zoom' });
  await waitFor(() => expect(slider).toBeEnabled());
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  const wheel = (deltaY: number, options: WheelEventInit = {}) =>
    fireEvent.wheel(viewport, { cancelable: true, deltaY, ...options });
  expect(wheel(-100, { ctrlKey: true })).toBe(true);
  expect(wheel(-100, { metaKey: true })).toBe(true);
  expect(wheel(-5, { deltaX: 60 })).toBe(true);
  expect(fireEvent.wheel(slider, { cancelable: true, deltaY: -100 })).toBe(true);
  expect(slider).toHaveValue('0');
  expect(wheel(-100)).toBe(false);
  expect(slider).toHaveValue('1');
  expect(viewport).toHaveClass('is-zoomed');
  expect(wheel(-1, { deltaMode: WheelEvent.DOM_DELTA_LINE })).toBe(false);
  expect(slider).toHaveValue('2');
  expect(wheel(100)).toBe(false);
  expect(slider).toHaveValue('1');
  view.rerender(<PhotoViewer {...callbacks} wheelAction="scroll" />);
  expect(wheel(100)).toBe(true);
  expect(slider).toHaveValue('1');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(slider).toHaveValue('0');
  expect(wheel(-100)).toBe(true);
  expect(slider).toHaveValue('0');
});
it('groups small wheel deltas and respects both zoom limits', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  render(<PhotoViewer {...props()} />);
  const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Preview zoom' });
  await waitFor(() => expect(slider).toBeEnabled());
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  for (let index = 0; index < 4; index++) fireEvent.wheel(viewport, { deltaY: -10 });
  expect(slider).toHaveValue('1');
  fireEvent.wheel(viewport, { deltaY: -10 });
  expect(slider).toHaveValue('2');
  fireEvent.change(slider, { target: { value: slider.max } });
  fireEvent.wheel(viewport, { deltaY: -100 });
  expect(slider).toHaveValue(slider.max);
  fireEvent.click(screen.getByRole('button', { name: 'Fit image' }));
  fireEvent.wheel(viewport, { deltaY: 100 });
  expect(slider).toHaveValue('0');
});
it('uses more steps for a larger original and reaches the same pixel size on each photo', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
  render(<PhotoViewer {...props()} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled());
  const slider = screen.getByRole('slider', { name: 'Preview zoom' });
  const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
  function loadPhoto(width: number, height: number) {
    const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
    const image = viewport.querySelector('.original-image')!;
    Object.defineProperties(image, {
      complete: { value: true },
      naturalWidth: { value: width },
      naturalHeight: { value: height },
    });
    fireEvent.load(image);
    return viewport.querySelector<HTMLElement>('.viewer-image-frame')!;
  }
  const large = loadPhoto(6000, 4000);
  const largeSteps = Number(slider.getAttribute('max'));
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  Object.defineProperties(large, {
    clientWidth: { get: () => parseFloat(large.style.width) },
    clientHeight: { get: () => parseFloat(large.style.height) },
  });
  Object.defineProperties(viewport, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
    scrollWidth: { get: () => large.clientWidth },
    scrollHeight: { get: () => large.clientHeight },
  });
  fireEvent.change(slider, { target: { value: '6' } });
  viewport.scrollLeft = large.clientWidth * 0.75 - 400;
  viewport.scrollTop = large.clientHeight * 0.25 - 300;
  fireEvent.change(slider, { target: { value: String(largeSteps) } });
  expect(viewport.scrollLeft).toBeCloseTo(48000 * 0.75 - 400);
  expect(viewport.scrollTop).toBeCloseTo(32000 * 0.25 - 300);
  expect(large).toHaveStyle({ width: '48000px', height: '32000px', imageRendering: 'pixelated' });
  expect(zoomIn).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  const small = loadPhoto(300, 600);
  expect(slider).toHaveValue('0');
  expect(small).toHaveStyle({ imageRendering: 'auto' });
  const smallSteps = Number(slider.getAttribute('max'));
  expect(smallSteps).toBeLessThan(largeSteps);
  for (let index = 0; index < smallSteps; index++) fireEvent.click(zoomIn);
  expect(small).toHaveStyle({ width: '2400px', height: '4800px', imageRendering: 'pixelated' });
  expect(zoomIn).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(zoomIn).toBeEnabled();
});
it('adjusts maximum zoom for the loaded preview, viewport and later original', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  let resize = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private callback: () => void) {}
      observe(element: HTMLElement) {
        if (element.classList.contains('viewer-canvas')) resize = this.callback;
      }
      disconnect() {}
    },
  );
  render(<PhotoViewer {...props()} initial={{ ...a, width: 6000, height: 4000 }} />);
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  const width = vi.spyOn(viewport, 'offsetWidth', 'get').mockReturnValue(800);
  vi.spyOn(viewport, 'offsetHeight', 'get').mockReturnValue(600);
  await waitFor(() => expect(viewport.querySelector('.viewer-rendition-high')).toBeTruthy());
  const preview = viewport.querySelector('.viewer-rendition-high')!;
  Object.defineProperties(preview, {
    complete: { value: true },
    naturalWidth: { value: 400 },
    naturalHeight: { value: 200 },
  });
  fireEvent.load(preview);
  const slider = screen.getByRole('slider', { name: 'Preview zoom' });
  expect(slider).toHaveAttribute('max', '6');
  fireEvent.change(slider, { target: { value: '6' } });
  const frame = viewport.querySelector('.viewer-image-frame')!;
  expect(frame).toHaveStyle({ width: '3200px', height: '1600px' });
  width.mockReturnValue(400);
  act(() => resize());
  expect(slider).toHaveAttribute('max', '9');
  expect(slider).toHaveValue('9');
  expect(frame).toHaveStyle({ width: '3200px', height: '1600px' });
  const original = viewport.querySelector('.original-image')!;
  Object.defineProperties(original, {
    complete: { value: true },
    naturalWidth: { value: 3200 },
    naturalHeight: { value: 1600 },
  });
  fireEvent.load(original);
  expect(slider).toHaveAttribute('max', '18');
  expect(slider).toHaveValue('9');
  expect(frame).toHaveStyle({ width: '3200px', height: '1600px', imageRendering: 'auto' });
});
it('tracks the visible photo on the minimap without navigating when panning with arrow keys', async () => {
  const drawImage = vi.fn();
  vi.spyOn(canvas2d, 'getContext').mockReturnValue({
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  render(<PhotoViewer {...props()} initial={{ ...a, width: null, height: null }} />);
  const viewport = screen.getByLabelText('Photo preview, drag to pan when zoomed');
  const scrollBy = vi.fn();
  const scrollTo = vi.fn();
  Object.defineProperties(viewport, {
    offsetWidth: { value: 600 },
    offsetHeight: { value: 500 },
    clientWidth: { value: 600 },
    clientHeight: { value: 500 },
    scrollWidth: { value: 1200 },
    scrollHeight: { value: 800 },
    scrollBy: { value: scrollBy },
    scrollTo: { value: scrollTo },
  });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Next photo' })).toBeEnabled());
  const original = viewport.querySelector('.original-image')!;
  Object.defineProperties(original, {
    complete: { value: true },
    naturalWidth: { value: 600 },
    naturalHeight: { value: 400 },
  });
  fireEvent.load(original);
  const zoom = screen.getByRole('slider', { name: 'Preview zoom' });
  fireEvent.change(zoom, { target: { value: '3' } });
  const minimap = screen.getByRole('button', { name: 'Photo minimap' });
  expect(minimap).toBeVisible();
  expect(viewport.querySelector('.viewer-image-frame')).toHaveStyle({
    width: '1200px',
    height: '800px',
  });
  expect(drawImage).toHaveBeenCalledWith(original, -160, -106.5, 320, 213);
  const marker = minimap.querySelector('span')!;
  fireEvent.scroll(viewport);
  expect(marker).toHaveStyle({ left: '25%', top: '18.75%', width: '50%', height: '62.5%' });
  minimap.setPointerCapture = vi.fn();
  minimap.hasPointerCapture = () => true;
  vi.spyOn(minimap, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 120, 80));
  vi.spyOn(marker, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 35, 60, 50));
  fireEvent.pointerDown(marker, { button: 0, clientX: 50, clientY: 40 });
  expect(scrollTo).toHaveBeenLastCalledWith(300, 150);
  fireEvent.pointerMove(minimap, { clientX: 80, clientY: 50 });
  expect(scrollTo).toHaveBeenLastCalledWith(600, 250);
  viewport.scrollLeft = 600;
  fireEvent.scroll(viewport);
  expect(marker).toHaveStyle({ left: '50%' });
  expect(drawImage).toHaveBeenCalledOnce();
  fireEvent.keyDown(minimap, { key: 'ArrowRight' });
  expect(scrollBy).toHaveBeenCalledWith(150, 0);
  expect(screen.getByRole('heading', { name: a.name })).toBeVisible();
  fireEvent.click(minimap);
  expect(viewport.scrollLeft).toBe(300);
  fireEvent.click(screen.getByRole('button', { name: 'Fit image' }));
  expect(minimap).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(screen.getByRole('button', { name: 'Photo minimap' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
  expect(screen.queryByRole('button', { name: 'Photo minimap' })).not.toBeInTheDocument();
  expect(zoom).toHaveValue('0');
});
it('labels offline cached previews without equating them with an accessible original', async () => {
  render(
    <PhotoViewer
      {...props()}
      status={{ ...status, roots: [{ ...root, availability: 'offline' }] }}
    />,
  );
  const original = document.querySelector('.original-image')!;
  fireEvent.error(original);
  fireEvent.error(original);
  expect(screen.getByText(/Original unavailable/)).toBeVisible();
  await screen.findByRole('img', { name: a.name });
});
it('shows failed previews and retry while keeping navigation and original protection explicit', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'thumbnails')
      return request.keys.map((key) => ({
        ...key,
        state: 'unavailable',
        error: 'Unsupported image format',
      }));
    return { previous: null, next: b };
  });
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  expect(await screen.findByText('Unsupported image format')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Rotate left' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Rotate right' })).toBeDisabled();
  expect(screen.getByText('The original has not been changed.')).toBeVisible();
  const before = vi.mocked(libraryData).mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Retry preview' }));
  await waitFor(() => expect(vi.mocked(libraryData).mock.calls.length).toBeGreaterThan(before));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Delete' });
  expect(callbacks.onAnnotate).not.toHaveBeenCalled();
});
it('shows navigation failure without pretending the collection ended', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'neighbors') throw new Error('Catalog temporarily unavailable');
    return [];
  });
  render(<PhotoViewer {...props()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog temporarily unavailable');
  expect(screen.getByRole('button', { name: 'Retry navigation' })).toBeVisible();
});

it('enables viewer controls for a cached gallery tier when all requested tiers are unavailable offline', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) =>
    request.kind === 'thumbnails'
      ? request.keys.map((key) => ({
          ...key,
          state: 'unavailable',
          ...(key.edge === 2048 ? { fallbackEdge: 1024 } : {}),
          error: 'Reconnect the original',
        }))
      : { previous: null, next: b },
  );
  render(
    <PhotoViewer
      {...props()}
      status={{ ...status, roots: [{ ...root, availability: 'offline' }] }}
    />,
  );
  expect(await screen.findByRole('img', { name: a.name })).toHaveAttribute(
    'src',
    expect.stringContaining('/1024/'),
  );
  expect(screen.getByRole('slider', { name: 'Preview zoom' })).toBeEnabled();
});

it('keeps the page viewer nonmodal, does not dismiss on image click, and closes on Escape', async () => {
  const callbacks = props();
  render(<PhotoViewer {...callbacks} />);
  const viewer = screen.getByRole('dialog', { name: 'Photo viewer' });
  expect(viewer).toHaveAttribute('aria-modal', 'false');
  expect(screen.getByRole('button', { name: 'Close photo viewer' })).toHaveFocus();
  const image = await screen.findByRole('img', { name: a.name });
  fireEvent.click(image);
  expect(callbacks.onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(viewer, { key: 'Escape' });
  expect(callbacks.onClose).toHaveBeenCalledOnce();
});

it('places X on the right and the catalog-backed animated heart before Info in the photo controls', async () => {
  let favorite = false;
  const callbacks = props();
  callbacks.onAnnotate.mockImplementation(async (patch) => {
    favorite = patch.favorite;
  });
  const original = vi.mocked(libraryData).getMockImplementation()!;
  vi.mocked(libraryData).mockImplementation(async (request, kind) =>
    request.kind === 'detail'
      ? { asset: { ...a, favorite }, root, companions: [], rawMetadata: null }
      : original(request, kind),
  );
  const { container } = render(<PhotoViewer {...callbacks} />);
  expect(container.querySelector('.viewer-toolbar')?.lastElementChild).toHaveAccessibleName(
    'Close photo viewer',
  );
  const heart = screen.getByRole('button', { name: 'Favorite photo' });
  const controls = screen.getByRole('group', { name: 'Photo controls' });
  expect(controls).toContainElement(heart);
  expect(heart.nextElementSibling).toBe(screen.getByRole('button', { name: 'Info' }));
  expect(container.querySelector('.viewer-photo')).not.toContainElement(controls);
  expect(container.querySelector('.photo-viewer')?.lastElementChild).toContainElement(controls);
  expect(heart).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(heart);
  await waitFor(() => expect(heart).toHaveAttribute('aria-pressed', 'true'));
  expect(callbacks.onAnnotate).toHaveBeenCalledWith(
    { favorite: true, rating: null, tags: null },
    'a',
  );
  expect(heart).toHaveClass('is-animating');
  const completion = new Event('AnimationEvent' in window ? 'animationend' : 'webkitAnimationEnd', {
    bubbles: true,
  });
  Object.defineProperty(completion, 'animationName', { value: 't-like-pop' });
  fireEvent(heart.querySelector('.t-like-heart')!, completion);
  expect(heart).not.toHaveClass('is-animating');
  fireEvent.click(heart);
  await waitFor(() => expect(heart).toHaveAttribute('aria-pressed', 'false'));
});
it('keeps a failed favorite write unfilled and reports the failure', async () => {
  const callbacks = props();
  callbacks.onAnnotate.mockRejectedValue(new Error('Catalog unavailable'));
  render(<PhotoViewer {...callbacks} />);
  const heart = screen.getByRole('button', { name: 'Favorite photo' });
  fireEvent.click(heart);
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
  expect(heart).toHaveAttribute('aria-pressed', 'false');
  expect(heart).not.toHaveClass('is-animating');
});
