import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '../../test/render';
import { libraryData } from '../../ipc';
import { SharedPage } from './SharedPage';
import type { SharedLink } from '../../bindings';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
const data = vi.mocked(libraryData);
const album: SharedLink = {
  id: 'a',
  title: 'Lakeside',
  album: 'Outdoors',
  count: 2,
  cover: { name: 'One.jpg', preview: 'AA==' },
  expires: String(Date.now() + 86400000),
  url: 'https://photos.example/s/#abc',
  passwordRequired: true,
  passcode: null,
  download: true,
  upload: true,
  opens: 3,
  lastOpened: String(Date.now()),
  active: true,
};
const single: SharedLink = {
  ...album,
  id: 'b',
  title: 'Evening',
  album: null,
  count: 1,
  cover: { name: 'Sunset.jpg', preview: 'AQ==' },
  passwordRequired: false,
  passcode: '123',
  download: false,
  upload: false,
  opens: 0,
  lastOpened: null,
};
afterEach(() => vi.resetAllMocks());

it('distinguishes an album from a photo and loads only the requested snapshot', async () => {
  data
    .mockResolvedValueOnce([album, single])
    .mockResolvedValueOnce([album.cover, { name: 'Two.jpg', preview: 'Ag==' }]);
  render(<SharedPage />);
  const row = within(await screen.findByRole('region', { name: 'Outdoors' }));
  expect(screen.getByRole('region', { name: 'Sunset.jpg' })).toBeInTheDocument();
  expect(row.getByText('Password required')).toBeInTheDocument();
  expect(screen.getByText('Passcode required')).toBeInTheDocument();
  expect(screen.queryByText('Two.jpg')).not.toBeInTheDocument();
  expect(row.getByDisplayValue(album.url)).toBeInTheDocument();
  expect(row.getByText('Accessed 3 times')).toBeInTheDocument();
  expect(screen.getByText('Not accessed yet')).toBeInTheDocument();
  fireEvent.click(row.getByRole('button', { name: 'Review photos' }));
  expect(await row.findByText('Two.jpg')).toBeInTheDocument();
  expect(data).toHaveBeenLastCalledWith({ kind: 'share_contents', id: 'a' }, 'shared_photos');
});

it('only revokes the chosen share after confirmation and leaves the other share active', async () => {
  data.mockResolvedValueOnce([album, single]).mockResolvedValueOnce([single]);
  render(<SharedPage />);
  const row = within(await screen.findByRole('region', { name: 'Outdoors' }));
  fireEvent.click(row.getByText('Delete share'));
  fireEvent.click(row.getByText('Cancel'));
  expect(data).toHaveBeenCalledTimes(1);
  fireEvent.click(row.getByText('Delete share'));
  fireEvent.click(row.getByText('Confirm deletion'));
  await waitFor(() => expect(screen.queryByText('Outdoors')).not.toBeInTheDocument());
  expect(data).toHaveBeenLastCalledWith({ kind: 'share_revoke', id: 'a' }, 'shared_links');
  expect(screen.getByText('Sunset.jpg')).toBeInTheDocument();
});

it('rejects earlier dates and extends the reviewed deadline in local time', async () => {
  const next = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const expires = String(new Date(next + 'T23:59:59.999').getTime());
  data.mockResolvedValueOnce([album]).mockResolvedValueOnce([{ ...album, expires }]);
  render(<SharedPage />);
  fireEvent.click(await screen.findByText('Extend expiry'));
  const date = screen.getByLabelText('New expiry date');
  fireEvent.change(date, { target: { value: '2000-01-01' } });
  expect(screen.getByText('Save new date')).toBeDisabled();
  fireEvent.change(date, { target: { value: next } });
  fireEvent.click(screen.getByText('Save new date'));
  expect(await screen.findByText(/Expiry extended/)).toBeInTheDocument();
  expect(data).toHaveBeenLastCalledWith(
    { kind: 'share_extend', id: 'a', expected_expires: album.expires, expires },
    'shared_links',
  );
  expect(screen.queryByText('Save new date')).not.toBeInTheDocument();
});

it('adds hours or days to the current expiry', async () => {
  data.mockResolvedValueOnce([album]).mockResolvedValueOnce([album]);
  render(<SharedPage />);
  fireEvent.click(await screen.findByText('Extend expiry'));
  fireEvent.change(screen.getByLabelText('Extend by'), { target: { value: 'duration' } });
  fireEvent.change(screen.getByLabelText(/Time to add/), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'hours' } });
  fireEvent.click(screen.getByText('Add time'));
  await screen.findByText(/Expiry extended/);
  expect(data).toHaveBeenLastCalledWith(
    {
      kind: 'share_extend',
      id: 'a',
      expected_expires: album.expires,
      expires: String(Number(album.expires) + 5 * 3600000),
    },
    'shared_links',
  );
});

it('shows a failed load, retries, and does not claim success on a rejected change', async () => {
  data
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce([album])
    .mockRejectedValueOnce(new Error('Share changed'))
    .mockResolvedValueOnce([]);
  render(<SharedPage />);
  await screen.findByRole('alert');
  expect(screen.queryByText('No shares yet')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Refresh'));
  fireEvent.click(await screen.findByText('Delete share'));
  fireEvent.click(screen.getByText('Confirm deletion'));
  await screen.findByRole('alert');
  expect(screen.getByText('Outdoors')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Refresh'));
  expect(await screen.findByText('No shares yet')).toBeInTheDocument();
});

it('keeps an ended share as a record without a usable link', async () => {
  data.mockResolvedValueOnce([{ ...album, active: false, url: '' }]).mockResolvedValueOnce([]);
  render(<SharedPage />);
  const row = within(await screen.findByRole('region', { name: 'Outdoors' }));
  expect(row.getByText(/This link no longer works/)).toBeInTheDocument();
  expect(row.getByText('Accessed 3 times')).toBeInTheDocument();
  expect(row.queryByRole('textbox')).not.toBeInTheDocument();
  expect(row.queryByText('Extend expiry')).not.toBeInTheDocument();
  fireEvent.click(row.getByText('Remove from list'));
  fireEvent.click(row.getByText('Confirm removal'));
  expect(await screen.findByText('Removed from the list.')).toBeInTheDocument();
});
