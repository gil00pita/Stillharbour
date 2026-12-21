import { fireEvent, render, screen, waitFor } from '../../test/render';
import { expect, it, vi } from 'vitest';
import { BatchToolbar } from '@/components/BatchToolbar';
function props() {
  return {
    loading: false,
    total: 2000,
    count: 2,
    busy: false,
    frozen: false,
    canCompare: true,
    onFreeze: vi.fn(async () => true),
    onFavorite: vi.fn(),
    onClear: vi.fn(),
    onTags: vi.fn().mockResolvedValue(true),
    onCompare: vi.fn(),
  };
}
it('shows a contextual explicit scope and adds pending tags without replacing existing tags', async () => {
  const callbacks = props();
  render(<BatchToolbar {...callbacks} />);
  expect(screen.getByRole('toolbar', { name: 'Selected photo actions' })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('2 selected');
  fireEvent.click(screen.getByRole('button', { name: 'Add tags' }));
  expect(screen.queryByRole('button', { name: 'Compare' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Hide tags' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Tags for selected photos' }), {
    target: { value: 'Family, Trips' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Hide tags' }));
  expect(screen.getByRole('button', { name: 'Compare' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add tags' }));
  expect(screen.getByRole('textbox', { name: 'Tags for selected photos' })).toHaveValue(
    'Family, Trips',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save tags to selection' }));
  await waitFor(() => expect(callbacks.onTags).toHaveBeenCalledWith(['Family, Trips']));
  fireEvent.click(await screen.findByRole('button', { name: 'Add tags' }));
  expect(screen.getByRole('textbox', { name: 'Tags for selected photos' })).toHaveValue('');
});
it('keeps all-query scope visible and prevents comparing implicit or hidden result members', () => {
  render(<BatchToolbar {...props()} count={2000} frozen canCompare={false} />);
  expect(screen.getByRole('status')).toHaveTextContent(/All matching results/);
  expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add to album' })).toBeDisabled();
});
it.each([0, 2])('offers Select all in selection mode with %i selected', async (count) => {
  const callbacks = props();
  render(<BatchToolbar {...callbacks} count={count} />);
  const toolbar = screen.getByRole('toolbar', { name: 'Selected photo actions' });
  for (const button of toolbar.querySelectorAll('button')) {
    expect(button.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
  }
  const select = screen.getByRole('button', { name: 'Select all' });
  expect(callbacks.onFreeze).not.toHaveBeenCalled();
  fireEvent.click(select);
  expect(callbacks.onFreeze).toHaveBeenCalledOnce();
  await waitFor(() => expect(select).toBeEnabled());
  expect(callbacks.onFavorite).not.toHaveBeenCalled();
});
it('guards Select all during loading, empty results and a pending native selection', () => {
  const callbacks = props();
  const { rerender } = render(<BatchToolbar {...callbacks} loading />);
  const select = screen.getByRole('button', { name: 'Select all' });
  expect(select).toBeDisabled();
  rerender(<BatchToolbar {...callbacks} total={0} />);
  expect(select).toBeDisabled();
  rerender(<BatchToolbar {...callbacks} onFreeze={() => new Promise(() => {})} />);
  fireEvent.click(select);
  expect(select).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Favorite' })).toBeDisabled();
  rerender(<BatchToolbar {...callbacks} frozen />);
  expect(screen.queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument();
});
it('allows a retry after a failed all-results selection and keeps the original count', async () => {
  const callbacks = props();
  callbacks.onFreeze.mockResolvedValueOnce(false);
  render(<BatchToolbar {...callbacks} />);
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
  expect(await screen.findByText(/Couldn’t select all results/)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('2 selected');
  expect(screen.getByRole('button', { name: 'Select all' })).toBeEnabled();
});
it('opens catalog album review for an explicit or frozen selection', () => {
  const onAlbum = vi.fn();
  render(<BatchToolbar {...props()} count={2000} frozen onAlbum={onAlbum} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to album' }));
  expect(onAlbum).toHaveBeenCalledOnce();
});
