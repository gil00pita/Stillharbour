import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/FilterPanel';
import { useLibraryController } from '@/hooks/use-library-controller';
import { libraryData } from '../../ipc';
import { defaultFilter, defaultQuery } from '../../library/model';
import type { AssetQuery, LibraryStatus } from '../../bindings';
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
const status: LibraryStatus = {
  roots: [
    {
      id: 'fixture-root',
      label: 'Family photos',
      fileCount: 42,
      displayPath: '/generated',
      mode: 'referenced',
      isBase: true,
      availability: 'online',
      filter: defaultFilter,
      lastScan: null,
    },
  ],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const onError = vi.fn();
const onRefresh = vi.fn(async () => {});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setupPopupLayout() {
  // Floating UI needs a visible anchor and viewport to position popups in jsdom.
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 320, 36),
  );
}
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
      if (request.kind === 'query')
        return { assets: [], total: 5, nextCursor: null, revision: '1' };
      if (request.kind === 'date_buckets') return [];
      if (request.kind === 'catalog_metadata' && request.request.kind === 'tag_usage')
        return { kind: 'tag_usage', data: [] };
      throw new Error('Unexpected');
    });
});
async function setup(albumScope?: AssetQuery, initialQuery = albumScope) {
  const onChange = vi.fn();
  const onClose = vi.fn();
  function Harness() {
    const c = useLibraryController({
      status,
      section: 'Photos',
      onError,
      onRefresh,
      initialQuery,
      albumScope,
    });
    return (
      <FilterPanel
        controller={c}
        status={status}
        section="Photos"
        onChange={(next) => {
          onChange(next);
          c.replaceQuery(next);
        }}
        onClose={onClose}
      />
    );
  }
  render(<Harness />);
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(expect.objectContaining({ kind: 'query' }), 'page'),
  );
  return { onChange, onClose };
}
it('updates library and sort cards immediately and clears the previous folder', async () => {
  const c = await setup(undefined, { ...defaultQuery, folder: 'Trips' });
  const library = within(screen.getByRole('radiogroup', { name: 'Library' }));
  const sort = within(screen.getByRole('radiogroup', { name: 'Sort' }));
  expect(library.getByRole('radio', { name: 'All libraries' })).toBeChecked();
  expect(sort.getAllByRole('radio')).toHaveLength(5);
  expect(sort.getByRole('radio', { name: /Capture Date/ })).toBeChecked();
  fireEvent.click(library.getByText('Family photos'));
  await waitFor(() => expect(screen.getByLabelText('Folder (relative)')).toHaveValue(''));
  fireEvent.click(sort.getByText('Filename'));
  await waitFor(() => expect(sort.getByRole('radio', { name: 'Filename' })).toBeChecked());
  expect(library.getByRole('radio', { name: /Family photos.*42/ })).toBeChecked();
  expect(c.onChange).toHaveBeenCalledWith(
    expect.objectContaining({ rootId: 'fixture-root', sort: 'name', folder: '' }),
  );
});
it('restores All libraries and capture order when resetting the cards', async () => {
  const c = await setup(undefined, { ...defaultQuery, rootId: 'fixture-root', sort: 'added' });
  expect(screen.getByRole('radio', { name: 'Recently added' })).toBeChecked();
  expect(screen.getByRole('radio', { name: /Family photos/ })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('radio', { name: 'All libraries' })).toBeChecked();
  expect(screen.getByRole('radio', { name: /Capture Date/ })).toBeChecked();
  expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining(defaultQuery));
});
it.each([{ albumId: 'family' }, { tag: '家族 صور 📷' }])(
  'keeps album membership fixed when resetting %o',
  async (membership) => {
    const scope = { ...defaultQuery, includeMissing: true, ...membership };
    const c = await setup(scope);
    expect(screen.queryByRole('button', { name: 'Album' })).not.toBeInTheDocument();
    if (scope.tag) {
      expect(screen.getByText(scope.tag)).toBeVisible();
      expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveAttribute('readonly');
      expect(screen.getByRole('switch', { name: 'Include tag descendants' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Remove Tag filter' })).not.toBeInTheDocument();
    }
    fireEvent.change(screen.getByRole('textbox', { name: 'Extension' }), {
      target: { value: 'png' },
    });
    await waitFor(() =>
      expect(c.onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ ...scope, extension: 'png' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining(scope));
  },
);
it('opens each date on click and updates the gallery after each choice', async () => {
  setupPopupLayout();
  const c = await setup();
  const dialog = within(screen.getByRole('dialog'));
  for (const [label, day] of [
    ['From date', '02'],
    ['Through date', '09'],
  ] as const) {
    const input = dialog.getByLabelText(label);
    fireEvent.change(input, { target: { value: '2026-06-01' } });
    fireEvent.click(input);
    const calendar = await dialog.findByRole('application', { name: label + ' calendar' });
    const dayButton = within(calendar).getByRole('button', {
      name: new RegExp(`Choose .*June 0?${Number(day)}, 2026`),
    });
    fireEvent.click(dayButton);
    await waitFor(() => expect(input).toHaveValue('2026-06-' + day));
    expect(c.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ [day === '02' ? 'fromDate' : 'throughDate']: '2026-06-' + day }),
    );
    expect(c.onClose).not.toHaveBeenCalled();
  }
  expect(c.onChange).toHaveBeenCalledWith(
    expect.objectContaining({ fromDate: '2026-06-02', throughDate: '2026-06-09' }),
  );
});
it('opens by keyboard and dismisses the calendar before the Filters dialog', async () => {
  setupPopupLayout();
  const c = await setup();
  const input = screen.getByLabelText('From date');
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  const calendar = await screen.findByRole('application', { name: 'From date calendar' });
  await waitFor(() => expect(calendar.contains(document.activeElement)).toBe(true));
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await waitFor(() => expect(calendar).not.toBeInTheDocument());
  expect(input).toHaveFocus();
  expect(c.onClose).not.toHaveBeenCalled();
  expect(c.onChange).not.toHaveBeenCalled();
});
it('rejects invalid dates and clears the picker when the filter is removed or reset', async () => {
  const c = await setup();
  const input = screen.getByLabelText('From date');
  fireEvent.change(input, { target: { value: '2026-02-29' } });
  expect(screen.getByRole('alert')).toHaveTextContent('YYYY-MM-DD');
  expect(c.onChange).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '2024-02-29' } });
  expect(c.onChange).toHaveBeenCalledWith(expect.objectContaining({ fromDate: '2024-02-29' }));
  fireEvent.input(input, { target: { value: '2024-02-2' } });
  await new Promise(requestAnimationFrame);
  expect(input).toHaveValue('2024-02-2');
  expect(c.onChange).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Remove From filter' }));
  await waitFor(() => expect(input).toHaveValue(''));
  fireEvent.change(input, { target: { value: '2026-02-28' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByLabelText('From date')).toHaveValue('');
  expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ fromDate: '' }));
});
it.each([
  { minBytes: '9223372036854775808' },
  { minBytes: '-1' },
  { minBytes: '2.5' },
  { minBytes: '9007199254740993', maxBytes: '9007199254740992' },
  { fromDate: '2026-06-02', throughDate: '2026-06-01' },
])('blocks invalid retained ranges even on direct submission: %o', async (bounds) => {
  const c = await setup(undefined, { ...defaultQuery, ...bounds });
  expect(screen.getByRole('alert')).toBeVisible();
  fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
  expect(c.onChange).not.toHaveBeenCalled();
  expect(c.onClose).not.toHaveBeenCalled();
});
it('keeps the last valid dates while other filters update during an incomplete edit', async () => {
  const c = await setup(undefined, { ...defaultQuery, fromDate: '2026-04-01' });
  fireEvent.input(screen.getByLabelText('From date'), { target: { value: '2026-04-' } });
  fireEvent.click(screen.getByRole('switch', { name: 'Favorites only' }));
  await waitFor(() =>
    expect(c.onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromDate: '2026-04-01', favoritesOnly: true }),
    ),
  );
  expect(within(screen.getByRole('dialog')).getByRole('alert')).toBeVisible();
  expect(screen.getByLabelText('From date')).toHaveValue('2026-04-');
});
it('keeps live filter chips beside Reset filters outside the scrolling fields', async () => {
  const c = await setup(undefined, { ...defaultQuery, extension: 'png', minBytes: '2000' });
  const chips = screen.getByLabelText('Active filters');
  expect(chips.closest('footer')).toContainElement(
    screen.getByRole('button', { name: 'Reset filters' }),
  );
  expect(chips.closest('fieldset')).toBeNull();
  fireEvent.click(within(chips).getByRole('button', { name: 'Remove Extension filter' }));
  expect(screen.getByLabelText('Extension')).toHaveValue('');
  fireEvent.click(within(chips).getByRole('button', { name: 'Remove Min size filter' }));
  expect(chips).toBeEmptyDOMElement();
  expect(c.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ extension: '', minBytes: '' }),
  );
});
it('updates both file size limits, preserves them across units and applies a star threshold', async () => {
  const c = await setup();
  const min = screen.getByRole('slider', { name: 'Minimum file size' });
  const max = screen.getByRole('slider', { name: 'Maximum file size' });
  expect(min).toHaveAttribute('aria-valuetext', 'No limit');
  expect(max).toHaveAttribute('aria-valuetext', 'No limit');
  expect(screen.getByRole('radio', { name: 'MB' })).toBeChecked();
  act(() => min.focus());
  fireEvent.keyDown(min, { key: 'ArrowRight' });
  await waitFor(() => expect(min).toHaveAttribute('aria-valuetext', '0.1 MB'));
  expect(await screen.findByRole('button', { name: 'Remove Min size filter' })).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'KB' }));
  await waitFor(() => expect(min).toHaveAttribute('aria-valuetext', '100 KB'));
  act(() => max.focus());
  fireEvent.keyDown(max, { key: 'ArrowLeft' });
  await waitFor(() => expect(max).toHaveAttribute('aria-valuetext', '1000 KB'));
  fireEvent.click(screen.getByRole('radio', { name: 'GB' }));
  await waitFor(() => expect(max).toHaveAttribute('aria-valuetext', '0.001 GB'));
  const rating = within(screen.getByRole('radiogroup', { name: 'Minimum rating' }));
  const four = rating.getByRole('radio', { name: '4 stars or higher' });
  fireEvent.click(four);
  await waitFor(() => expect(four).toBeChecked());
  expect(c.onChange).toHaveBeenCalledWith(
    expect.objectContaining({ minBytes: '100000', maxBytes: '1000000', minRating: 4 }),
  );
});
it('keeps exact saved sizes above Number precision and allows any rating', async () => {
  const size = '9007199254740993';
  const c = await setup(undefined, {
    ...defaultQuery,
    minBytes: size,
    maxBytes: size,
    minRating: 3,
  });
  fireEvent.click(screen.getByRole('radio', { name: 'GB' }));
  await waitFor(() =>
    expect(screen.getByRole('slider', { name: 'Maximum file size' })).toHaveAttribute(
      'aria-valuetext',
      '9007199.254740993 GB',
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear minimum rating' }));
  expect(screen.getByText('Any rating')).toBeVisible();
  expect(c.onChange).toHaveBeenCalledWith(
    expect.objectContaining({ minBytes: size, maxBytes: size, minRating: null }),
  );
});
it('removes either size limit at its outer stop and supports keyboard ratings', async () => {
  const c = await setup(undefined, { ...defaultQuery, minBytes: '1501', maxBytes: '4000' });
  const min = screen.getByRole('slider', { name: 'Minimum file size' });
  const max = screen.getByRole('slider', { name: 'Maximum file size' });
  act(() => min.focus());
  fireEvent.keyDown(min, { key: 'Home' });
  await waitFor(() => expect(min).toHaveAttribute('aria-valuetext', 'No limit'));
  expect(max).toHaveAttribute('aria-valuetext', '0.004 MB');
  act(() => max.focus());
  fireEvent.keyDown(max, { key: 'End' });
  await waitFor(() => expect(max).toHaveAttribute('aria-valuetext', 'No limit'));
  const stars = within(screen.getByRole('radiogroup', { name: 'Minimum rating' }));
  expect(stars.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
  const first = stars.getByRole('radio', { name: '1 star or higher' });
  act(() => first.focus());
  fireEvent.keyDown(first, { key: 'End' });
  await waitFor(() => expect(stars.getByRole('radio', { name: '5 stars' })).toBeChecked());
  expect(c.onChange).toHaveBeenCalledWith(
    expect.objectContaining({ minBytes: '', maxBytes: '', minRating: 5 }),
  );
});
it('resets both size limits and the live star rating', async () => {
  const c = await setup(undefined, {
    ...defaultQuery,
    minBytes: '1501',
    maxBytes: '4000',
    minRating: 2,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  for (const thumb of screen.getAllByRole('slider')) {
    expect(thumb).toHaveAttribute('aria-valuetext', 'No limit');
  }
  expect(screen.getByText('Any rating')).toBeVisible();
  expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining(defaultQuery));
});
it('updates results once after rapid typing and keeps the panel open', async () => {
  const c = await setup();
  expect(screen.queryByText(/matching photos/i)).not.toBeInTheDocument();
  expect(screen.queryByText('Library availability')).not.toBeInTheDocument();
  for (const name of ['Apply filters', 'Select all results', 'Uniform grid'])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  const extension = screen.getByLabelText('Extension');
  vi.mocked(libraryData).mockClear();
  for (const value of ['j', 'jp', 'jpg']) fireEvent.change(extension, { target: { value } });
  expect(c.onChange).not.toHaveBeenCalled();
  // The asset feed requests the page in an effect after the filter callback.
  await waitFor(() =>
    expect(
      vi.mocked(libraryData).mock.calls.filter(([request]) => request.kind === 'query'),
    ).toEqual([
      [expect.objectContaining({ query: expect.objectContaining({ extension: 'jpg' }) }), 'page'],
    ]),
  );
  expect(c.onChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ extension: 'jpg' }));
  expect(c.onClose).not.toHaveBeenCalled();
});
it('shows up to five matching tags in usage order and filters by the selected label', async () => {
  setupPopupLayout();
  const c = await setup();
  const input = screen.getByRole('combobox', { name: 'Tag' });
  const usage = ['Travel', 'Beach', 'Family', 'Music', 'Pets', 'Family trip', 'Family, 旅行'].map(
    (label, index) => ({ label, count: 20 - index }),
  );
  vi.mocked(libraryData).mockResolvedValueOnce({ kind: 'tag_usage', data: usage });
  await act(async () => input.focus());
  const list = within(await screen.findByRole('listbox', { name: 'Tag' }));
  expect(list.getAllByRole('option').map((row) => row.textContent)).toEqual([
    'Travel20',
    'Beach19',
    'Family18',
    'Music17',
    'Pets16',
  ]);
  fireEvent.input(input, { target: { value: 'FAM' } });
  await waitFor(() => expect(list.getAllByRole('option')).toHaveLength(3));
  fireEvent.click(list.getByRole('option', { name: /Family, 旅行/ }));
  await screen.findByRole('button', { name: 'Remove Tag filter' });
  expect(input).toHaveValue('');
  expect(c.onClose).not.toHaveBeenCalled();
  expect(
    vi.mocked(libraryData).mock.calls.filter(([request]) => request.kind === 'catalog_metadata'),
  ).toHaveLength(1);
  await waitFor(() =>
    expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tag: 'Family, 旅行' })),
  );
});
it('dismisses tag suggestions before the first animation frame without closing Filters', async () => {
  setupPopupLayout();
  const c = await setup();
  vi.mocked(libraryData).mockResolvedValueOnce({
    kind: 'tag_usage',
    data: [{ label: 'Family', count: 14 }],
  });
  const input = screen.getByRole('combobox', { name: 'Tag' });
  // The list can be visible before the popup installs its document listener.
  vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
  await act(async () => input.focus());
  await screen.findByRole('option', { name: /Family/ });
  expect(input).toHaveAttribute('aria-expanded', 'true');
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false);
  await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
  expect(input).toHaveFocus();
  expect(c.onClose).not.toHaveBeenCalled();
  expect(c.onChange).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true);
});
it('dismisses suggestions before the panel and selects a tag with the keyboard', async () => {
  setupPopupLayout();
  const c = await setup();
  vi.mocked(libraryData).mockResolvedValueOnce({
    kind: 'tag_usage',
    data: [{ label: 'Family', count: 14 }],
  });
  const input = screen.getByRole('combobox', { name: 'Tag' });
  await act(async () => input.focus());
  await screen.findByRole('option', { name: /Family/ });
  fireEvent.keyDown(input, { key: 'Escape' });
  await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
  expect(c.onClose).not.toHaveBeenCalled();
  fireEvent.input(input, { target: { value: 'fam' } });
  await screen.findByRole('option', { name: /Family/ });
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  await waitFor(() => expect(input).toHaveAttribute('aria-activedescendant'));
  fireEvent.keyDown(input, { key: 'Enter' });
  await screen.findByRole('button', { name: 'Remove Tag filter' });
  await waitFor(() =>
    expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tag: 'Family' })),
  );
});
it('allows manual entry when loading tag suggestions fails', async () => {
  const c = await setup();
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Unavailable'));
  const input = screen.getByRole('combobox', { name: 'Tag' });
  await act(async () => input.focus());
  expect(await screen.findByText(/Tag suggestions are unavailable/)).toBeVisible();
  fireEvent.input(input, { target: { value: 'Manual' } });
  await waitFor(() =>
    expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tag: 'Manual' })),
  );
});
it('turns one exact tag into a removable chip without submitting on Enter', async () => {
  const c = await setup();
  const input = screen.getByRole('combobox', { name: 'Tag' });
  await act(async () => input.focus());
  fireEvent.input(input, { target: { value: 'Family, 旅行' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(await screen.findByText('Family, 旅行')).toBeVisible();
  // The combobox can finish syncing its native input after the chip renders.
  await waitFor(() => {
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('readonly');
  });
  await waitFor(() =>
    expect(c.onChange).toHaveBeenCalledWith(expect.objectContaining({ tag: 'Family, 旅行' })),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove Tag filter' }));
  await waitFor(() => expect(input).not.toHaveAttribute('readonly'));
  await waitFor(() =>
    expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tag: '' })),
  );
  expect(screen.queryByText('Family, 旅行')).not.toBeInTheDocument();
});
it('removes a saved tag from the input and footer on reset', async () => {
  const c = await setup(undefined, { ...defaultQuery, tag: 'Family' });
  expect(screen.getByRole('button', { name: 'Remove active tag filter' })).toHaveTextContent(
    'Family',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.queryByText('Family')).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveValue('');
  expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ tag: '' }));
});
it('flushes the final valid edit on Escape', async () => {
  const c = await setup();
  fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), { target: { value: 'Draft' } });
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(c.onClose).toHaveBeenCalledOnce();
  expect(c.onChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ tag: 'Draft' }));
});
it('cancels a pending edit when resetting', async () => {
  const c = await setup();
  fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), { target: { value: 'Draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveValue('');
  expect(c.onChange).not.toHaveBeenCalled();
});
it('updates review segments and switches without closing', async () => {
  const c = await setup();
  const review = within(screen.getByRole('radiogroup', { name: 'Review flag' }));
  expect(review.getByRole('radio', { name: 'All photos' })).toBeChecked();
  // The native input checks before the controlled query renders its active filter.
  for (const [name, chip] of [
    ['Rejected only', 'Rejected'],
    ['Not rejected', 'Not rejected'],
  ] as const) {
    const radio = review.getByRole('radio', { name });
    fireEvent.click(radio);
    expect(await screen.findByRole('button', { name: chip })).toBeVisible();
    expect(radio).toBeChecked();
  }
  for (const [name, chip] of [
    ['Favorites only', 'Favorites'],
    ['Include tag descendants', 'Tag descendants'],
    ['Include missing files', 'Include missing'],
  ] as const) {
    const toggle = screen.getByRole('switch', { name });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(await screen.findByRole('button', { name: chip })).toBeVisible();
    expect(toggle).toBeChecked();
  }
  expect(screen.getByRole('switch', { name: /Similar groups/ })).toBeDisabled();
  expect(c.onClose).not.toHaveBeenCalled();
  expect(c.onChange).toHaveBeenLastCalledWith(
    expect.objectContaining({
      rejected: false,
      favoritesOnly: true,
      tagDescendants: true,
      includeMissing: true,
    }),
  );
});
it('resets the switches and clears a saved review flag', async () => {
  const c = await setup(undefined, {
    ...defaultQuery,
    rejected: true,
    favoritesOnly: true,
    includeMissing: true,
    tagDescendants: true,
  });
  expect(screen.getByRole('radio', { name: 'Rejected only' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('radio', { name: 'All photos' })).toBeChecked();
  for (const toggle of screen.getAllByRole('switch')) expect(toggle).not.toBeChecked();
  expect(c.onChange).toHaveBeenLastCalledWith(expect.objectContaining(defaultQuery));
});
