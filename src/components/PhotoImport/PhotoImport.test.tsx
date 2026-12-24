import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { openImportLink, pickDirectory } from '../../ipc';
import { PhotoImport } from '@/components/PhotoImport';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  pickDirectory: vi.fn(),
  openImportLink: vi.fn(),
}));

const selected = { id: 'opaque', displayPath: 'D:/Generated', identityAvailable: true };
beforeEach(() => {
  vi.mocked(pickDirectory).mockReset().mockResolvedValue(selected);
  vi.mocked(openImportLink).mockReset().mockResolvedValue(true);
});

async function choose(source: string) {
  const onSelected = vi.fn();
  render(<PhotoImport disabled={false} onSelected={onSelected} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
  fireEvent.click(await screen.findByRole('button', { name: source }));
  return onSelected;
}

it.each(['Camera or device', 'Server or NAS'])(
  'reviews %s before accepting only a native folder',
  async (source) => {
    const onSelected = await choose(source);
    expect(pickDirectory).not.toHaveBeenCalled();
    expect(openImportLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Choose source folder' }));
    await waitFor(() => expect(onSelected).toHaveBeenCalledWith(selected));
  },
);

it('clears the link and returns focus to its source when going back', async () => {
  await choose('Web URL');
  const url = screen.getByRole('textbox', { name: 'HTTPS link' });
  fireEvent.change(url, { target: { value: 'https://photos.example.org/private' } });
  fireEvent.click(screen.getByRole('button', { name: 'All import sources' }));
  const source = screen.getByRole('button', { name: 'Web URL' });
  expect(source).toHaveFocus();
  fireEvent.click(source);
  expect(screen.getByRole('textbox', { name: 'HTTPS link' })).toHaveValue('');
  expect(openImportLink).not.toHaveBeenCalled();
});

it('keeps a canceled or failed picker in the dialog and supports retry', async () => {
  vi.mocked(pickDirectory)
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(new Error('Drive missing'));
  const onSelected = await choose('Folder');
  const button = screen.getByRole('button', { name: 'Folder' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Drive missing');
  expect(onSelected).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(onSelected).toHaveBeenCalledOnce());
});

it('requires an explicit browser review and a separate folder selection for web downloads', async () => {
  const onSelected = await choose('Web URL');
  const link = screen.getByRole('textbox', { name: 'HTTPS link' });
  const review = screen.getByRole('button', { name: 'Review and open in browser' });
  expect(review).toBeDisabled();
  fireEvent.change(link, { target: { value: 'https://photos.example.org/share' } });
  expect(openImportLink).not.toHaveBeenCalled();
  vi.mocked(openImportLink).mockResolvedValueOnce(false);
  fireEvent.click(review);
  await waitFor(() => expect(review).toBeEnabled());
  expect(screen.queryByText(/Link sent/)).not.toBeInTheDocument();
  fireEvent.click(review);
  expect(await screen.findByText(/Link sent/)).toBeVisible();
  expect(link).toHaveValue('');
  expect(onSelected).not.toHaveBeenCalled();
  expect(pickDirectory).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Choose downloaded folder' }));
  await waitFor(() => expect(onSelected).toHaveBeenCalledWith(selected));
});
