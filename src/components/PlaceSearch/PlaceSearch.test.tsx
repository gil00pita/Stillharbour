import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { libraryData } from '../../ipc';
import { PlaceSearch } from '@/components/PlaceSearch';
import type { PlaceSearchReply, PlaceSummary } from '../../bindings';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
const london: PlaceSummary = {
  id: 'places-v1:city:2643743',
  label: 'London, England, United Kingdom',
  kind: 'city',
  area: 'Within 25 km of the city centre',
  bounds: { west: -0.5, east: 0.3, south: 51.2, north: 51.8 },
};
const portugal: PlaceSummary = {
  id: 'places-v1:country:PRT',
  label: 'Portugal',
  kind: 'country',
  area: 'Approximate country or territory boundaries',
  bounds: { west: -31.3, east: -6.1, south: 30.0, north: 42.2 },
};
const changed = vi.fn();
function reply(
  matches: PlaceSummary[] = [],
  selected: PlaceSummary | null = null,
): PlaceSearchReply {
  return {
    matches,
    selected,
    more: false,
    credits: 'GeoNames · CC BY 4.0; Natural Earth · public domain',
  };
}
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  changed.mockReset();
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind !== 'places') throw new Error('Unexpected request');
      return reply(
        request.text ? [london, portugal] : [],
        request.selected_id ? london : null,
      ) as never;
    });
});

it('offers labelled geographic matches and applies only the explicitly chosen place', async () => {
  render(<PlaceSearch onChange={changed} />);
  expect(libraryData).not.toHaveBeenCalled();
  act(() => screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }).focus());
  const input = await screen.findByRole('searchbox', { name: 'Search filenames, dates or places' });
  await waitFor(() => expect(input).toHaveFocus());
  fireEvent.change(input, { target: { value: 'London' } });
  const choose = await screen.findByRole('button', { name: /London, England, United Kingdom/ });
  expect(choose).toHaveTextContent('Within 25 km');
  expect(screen.getByText(/Only photos with indexed GPS/)).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(choose);
  expect(changed).toHaveBeenCalledWith(london);
  await waitFor(() =>
    expect(
      screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }),
    ).toHaveFocus(),
  );
});

it('dismisses suggestions with Escape before allowing the browser to clear the search', async () => {
  render(<PlaceSearch onChange={changed} />);
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'London' } });
  await screen.findByRole('button', { name: /London, England, United Kingdom/ });
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false);
  expect(input).toHaveValue('London');
  expect(input).toHaveAttribute('aria-expanded', 'false');
  expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true);
  expect(changed).not.toHaveBeenCalled();
});

it('clears an existing place and can close without changing the query', async () => {
  render(<PlaceSearch selectedId={london.id} onChange={changed} />);
  act(() => screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }).focus());
  expect(await screen.findByText(`Selected: ${london.label}`)).toBeVisible();
  const input = screen.getByRole('searchbox', { name: 'Search filenames, dates or places' });
  fireEvent.click(screen.getByRole('button', { name: 'Close place search' }));
  expect(changed).not.toHaveBeenCalled();
  await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(input).toHaveFocus();

  // close() already focused the input; a second focus() cannot reopen it.
  fireEvent.click(input);
  await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'true'));
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(dialog).toHaveAttribute('data-state', 'open'));
  const clear = within(dialog).getByRole('button', { name: 'Clear place filter' });
  expect(clear).toBeVisible();
  expect(clear).toBeEnabled();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(clear);
  expect(changed).toHaveBeenCalledExactlyOnceWith(null);
});

it('reports a failed lookup and retries without applying a fictional place', async () => {
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Offline index unavailable.'));
  render(<PlaceSearch onChange={changed} />);
  act(() => screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }).focus());
  expect(await screen.findByRole('alert')).toHaveTextContent('Offline index unavailable.');
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry place search' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.getByRole('searchbox')).toHaveAttribute('aria-expanded', 'false');
});

it('discards a late lookup after another search has completed', async () => {
  let release: ((value: PlaceSearchReply) => void) | undefined;
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind !== 'places') throw new Error('Unexpected request');
    if (request.text === 'London')
      return (await new Promise<PlaceSearchReply>((resolve) => {
        release = resolve;
      })) as never;
    return reply(request.text === 'Portugal' ? [portugal] : []) as never;
  });
  render(<PlaceSearch onChange={changed} />);
  act(() => screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }).focus());
  const input = await screen.findByRole('searchbox', { name: 'Search filenames, dates or places' });
  fireEvent.change(input, { target: { value: 'London' } });
  await waitFor(() => expect(release).toBeDefined());
  fireEvent.change(input, { target: { value: 'Portugal' } });
  expect(await screen.findByRole('button', { name: /Portugal Approximate/ })).toBeVisible();
  release?.(reply([london]));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: /London, England/ })).not.toBeInTheDocument(),
  );
  expect(changed).not.toHaveBeenCalled();
});

it('keeps the picker unavailable while catalog actions block filter changes', () => {
  render(<PlaceSearch onChange={changed} disabled />);
  expect(
    screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }),
  ).toBeDisabled();
  expect(libraryData).not.toHaveBeenCalled();
});

it('lets an unavailable saved place be cleared without claiming it is still loading', async () => {
  vi.mocked(libraryData).mockRejectedValue(new Error('This place is unavailable.'));
  render(<PlaceSearch selectedId="places-v1:city:missing" onChange={changed} />);
  act(() => screen.getByRole('searchbox', { name: 'Search filenames, dates or places' }).focus());
  expect(await screen.findByRole('alert')).toHaveTextContent('This place is unavailable.');
  expect(screen.getByText('Selected: Place details unavailable')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear place filter' }));
  expect(changed).toHaveBeenCalledWith(null);
});

it('keeps filename results clear when there are no matching places', async () => {
  vi.mocked(libraryData).mockResolvedValue(reply([]) as never);
  render(<PlaceSearch onChange={changed} />);
  const input = screen.getByRole('searchbox');
  act(() => input.focus());
  fireEvent.change(input, { target: { value: 'Generated-00.jpg' } });
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Generated-00.jpg' }),
      'places',
    ),
  );
  await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
