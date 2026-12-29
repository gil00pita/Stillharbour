import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { library, libraryData } from '../../ipc';
import { ShareDialog, SharedLinks } from '@/components/ShareDialog';
import { readSetup, saveSetup } from '@/utils/setup-preferences';
import { defaultQuery } from '../../library/model';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  library: vi.fn(),
  libraryData: vi.fn(),
}));

const origin = 'https://photos.example:8443';
const link = {
  id: 'link',
  album: 'Private name',
  cover: { name: 'Sun.jpg', preview: 'AA==' },
  title: 'Shared photos',
  count: 2,
  url: origin + '/s/36330639-e3d8-426a-92eb-d6b174331b10#' + 'b'.repeat(32),
  passcode: 'test123',
  passwordRequired: false,
  download: false,
  upload: false,
  expires: '2000000000000',
  opens: 0,
  lastOpened: null,
  active: true,
};
const source = {
  kind: 'album' as const,
  query: { ...defaultQuery, tag: 'Private name' },
  count: 2,
};
const draft = { id: 'review', previews: ['AA==', 'AQ=='], origin };
const open = (catalogId = 'one') =>
  render(<ShareDialog catalogId={catalogId} source={source} onClose={vi.fn()} />);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
beforeEach(() => {
  vi.mocked(library).mockResolvedValue({ kind: 'done' });
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'share_prepare') return draft;
    if (request.kind === 'share_publish') return link;
    if (request.kind === 'share_list') return [link];
    if (request.kind === 'share_inbox')
      return [{ id: 'guest-1', gallery: 'Private event', preview: 'AA==' }];
    if (request.kind === 'share_discard_upload') return [];
    if (request.kind === 'share_revoke') return [];
    throw new Error('Unexpected request');
  });
  saveSetup('one', {
    ...readSetup('one'),
    mobile: { provider: 'custom', hostname: 'photos.example', port: '8443' },
  });
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('requires Continue before remembering the warning, scoped to this catalog and resettable', async () => {
  const first = open();
  expect(screen.getByText(/take screenshots/)).toBeVisible();
  expect(screen.getByText(/Closing the app ends/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Don’t show again' }));
  click('Cancel');
  first.unmount();
  expect(libraryData).not.toHaveBeenCalled();
  const second = open();
  const warningDialog = screen.getByRole('dialog');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Don’t show again' }));
  click('Continue');
  await screen.findByText(/2 photos/);
  expect(screen.getByRole('dialog')).toBe(warningDialog);
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Share album');
  expect(libraryData).toHaveBeenCalledExactlyOnceWith(
    { kind: 'share_prepare', source, origin },
    'share_draft',
  );
  second.unmount();
  expect(library).toHaveBeenCalledWith({ kind: 'share_discard', id: 'review' });
  const again = open();
  expect(await screen.findByText(/2 photos/)).toBeVisible();
  again.unmount();
  const other = open('two');
  expect(screen.getByText('Before you share')).toBeVisible();
  other.unmount();
  const manage = render(<SharedLinks catalogId="one" />);
  click('Show sharing warning again');
  manage.unmount();
  open();
  expect(screen.getByText('Before you share')).toBeVisible();
});

it('copies and shares the complete gallery URL without including the passcode', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      share: { value: share },
      clipboard: { value: { writeText } },
    }),
  );
  open();
  click('Continue');
  await screen.findByRole('button', { name: 'Create link' });
  click('Create link');
  await screen.findByDisplayValue(link.url);
  click('Copy link');
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(link.url));
  click('Share gallery link');
  await waitFor(() => expect(share).toHaveBeenCalledWith({ title: link.title, url: link.url }));
});

it('keeps warning by default and publishes only the reviewed draft on explicit action', async () => {
  const first = open();
  click('Continue');
  expect(await screen.findByRole('textbox', { name: /Gallery title/ })).toHaveValue(
    'Shared photos',
  );
  expect(screen.getAllByRole('img')).toHaveLength(2);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Require a generated passcode' }));
  click('Create link');
  expect(await screen.findByDisplayValue(link.url)).toBeVisible();
  expect(screen.getByText(link.passcode)).toBeVisible();
  expect(libraryData).toHaveBeenLastCalledWith(
    {
      kind: 'share_publish',
      id: 'review',
      title: 'Shared photos',
      days: 7,
      origin,
      local_port: 47831,
      protected: true,
      access: { password: null, expires: null, download: false, upload: false },
    },
    'shared_link',
  );
  first.unmount();
  open();
  expect(screen.getByText('Before you share')).toBeVisible();
});

it('publishes a matching default HTTPS address without a port', async () => {
  const clean = 'https://photos.example';
  saveSetup('one', {
    ...readSetup('one'),
    mobile: { provider: 'custom', hostname: 'photos.example', port: '443', localPort: '8132' },
  });
  vi.mocked(libraryData).mockResolvedValueOnce({ ...draft, origin: clean });
  open();
  click('Continue');
  expect(await screen.findByText('Desktop host · https://photos.example')).toBeVisible();
  expect(screen.getByText('Local proxy target · http://127.0.0.1:8132')).toBeVisible();
  click('Create link');
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'share_publish', origin: clean, local_port: 8132 }),
      'shared_link',
    ),
  );
});

it('never submits a plain HTTP origin for gallery publication', async () => {
  saveSetup('one', {
    ...readSetup('one'),
    mobile: { provider: 'custom', hostname: 'photos.example', port: '80' },
  });
  vi.mocked(libraryData).mockResolvedValueOnce({ ...draft, origin: 'http://photos.example' });
  open();
  click('Continue');
  expect(await screen.findByText(/Photo sharing requires HTTPS/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Create link' })).toBeDisabled();
  expect(libraryData).toHaveBeenCalledExactlyOnceWith(
    { kind: 'share_prepare', source, origin: null },
    'share_draft',
  );
});

it('blocks publication for missing or different host settings', async () => {
  const initial = open('two');
  click('Continue');
  expect(await screen.findByText(/Save a hostname/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Create link' })).toBeDisabled();
  initial.unmount();
  vi.mocked(libraryData).mockResolvedValueOnce({ ...draft, origin: 'https://other.example:8443' });
  open();
  click('Continue');
  expect(await screen.findByText(/The saved address changed/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Create link' })).toBeDisabled();
});

it('does not publish when preview preparation fails', async () => {
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Photo unavailable'));
  open();
  click('Continue');
  expect(await screen.findByRole('alert')).toHaveTextContent('Photo unavailable');
  expect(screen.getByRole('button', { name: 'Create link' })).toBeDisabled();
});

it('shows the warning again if the preference cannot be stored', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage unavailable');
  });
  const first = open();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Don’t show again' }));
  click('Continue');
  await screen.findByText(/2 photos/);
  first.unmount();
  open();
  expect(screen.getByText('Before you share')).toBeVisible();
});

it('lists and revokes the chosen link', async () => {
  render(<SharedLinks catalogId="one" />);
  click('Shared links');
  await screen.findByDisplayValue(link.url);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Revoke link' })).toBeEnabled());
  click('Revoke link');
  expect(await screen.findByText(/No active links/)).toBeVisible();
  expect(libraryData).toHaveBeenLastCalledWith(
    { kind: 'share_revoke', id: link.id },
    'shared_links',
  );
});

it('requires a valid custom date and password and sends only chosen permissions', async () => {
  open();
  click('Continue');
  await screen.findByLabelText('Link expires after');
  fireEvent.change(screen.getByLabelText('Link expires after'), { target: { value: 'date' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Set a password' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Provider: allow photo uploads' }));
  const submit = screen.getByRole('button', { name: 'Create link' });
  expect(submit).toBeDisabled();
  const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  fireEvent.change(screen.getByLabelText(/Expiry date/), { target: { value: date } });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Gallery password/), {
    target: { value: 'Chosen by owner 🎞' },
  });
  fireEvent.click(submit);
  await screen.findByDisplayValue(link.url);
  expect(libraryData).toHaveBeenLastCalledWith(
    expect.objectContaining({
      kind: 'share_publish',
      protected: false,
      access: {
        password: 'Chosen by owner 🎞',
        expires: String(new Date(date + 'T23:59:59.999').getTime()),
        upload: true,
        download: false,
      },
    }),
    'shared_link',
  );
});

it('expires a custom number of hours or days after creation', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
  open();
  click('Continue');
  await screen.findByLabelText('Link expires after');
  fireEvent.change(screen.getByLabelText('Link expires after'), { target: { value: 'custom' } });
  const amount = screen.getByLabelText(/Link lasts for/);
  const submit = screen.getByRole('button', { name: 'Create link' });
  for (const invalid of ['', '0', '1.5', '8785']) {
    fireEvent.change(amount, { target: { value: invalid } });
    expect(submit).toBeDisabled();
  }
  fireEvent.change(amount, { target: { value: '36' } });
  fireEvent.click(submit);
  await screen.findByDisplayValue(link.url);
  expect(libraryData).toHaveBeenLastCalledWith(
    expect.objectContaining({
      access: expect.objectContaining({ expires: String(1_900_000_000_000 + 36 * 3600000) }),
    }),
    'shared_link',
  );
});

it('reviews guest contributions separately and opens only the chosen native copy', async () => {
  render(<SharedLinks catalogId="one" />);
  click('Received photos');
  expect(await screen.findByText('Private event')).toBeVisible();
  expect(library).not.toHaveBeenCalled();
  click('Open copy');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Discard upload' })).toBeEnabled());
  expect(library).toHaveBeenCalledWith({ kind: 'share_open_upload', id: 'guest-1' });
  click('Discard upload');
  expect(await screen.findByText('No photos received yet.')).toBeVisible();
  expect(libraryData).toHaveBeenLastCalledWith(
    { kind: 'share_discard_upload', id: 'guest-1' },
    'share_inbox',
  );
});
