import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { libraryData } from '@/ipc';
import { DevicePreferences } from '@/components/MobileSetup';
import { readSetup, saveSetup, type MobileAddress } from '@/utils/setup-preferences';
import { WebServerSettings } from '@/components/WebServerSettings';

vi.mock('@/ipc', async (original) => ({
  ...(await original<typeof import('@/ipc')>()),
  libraryData: vi.fn(),
}));

const request = vi.mocked(libraryData);
const address: MobileAddress = {
  hostname: 'photos.example',
  provider: 'custom',
  port: '443',
  localPort: '8132',
};
const origin = 'https://photos.example';
const off = { configuredOrigin: origin, enabled: false, passwordSet: false, localPort: null };
const ready = { ...off, passwordSet: true };
const on = { ...ready, enabled: true, localPort: 8132 };
const toggle = () => screen.getByRole('switch', { name: 'Enable web server' });
const enter = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const password = 'generated test password';

afterEach(() => {
  request.mockReset();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('uses only a saved HTTPS address, requires a confirmed password and signs out on rotation and stop', async () => {
  request
    .mockResolvedValueOnce(off)
    .mockResolvedValueOnce(ready)
    .mockResolvedValueOnce(on)
    .mockResolvedValueOnce(on)
    .mockResolvedValueOnce(ready);
  saveSetup('generated', { ...readSetup('generated'), mobile: address });
  const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
  vi.stubGlobal('navigator', { platform: 'Win32', userAgent: navigator.userAgent, clipboard });
  render(<DevicePreferences catalogId="generated" />);
  await screen.findByText(/Set a login password below/);
  expect(toggle()).toBeDisabled();
  const set = screen.getByRole('button', { name: 'Set password' });
  const first = screen.getByLabelText('New login password');
  expect(first).toHaveAttribute('type', 'password');
  enter('New login password', 'á'.repeat(65));
  expect(screen.getByText(/Some characters/)).toBeVisible();
  enter('New login password', password);
  enter('Confirm login password', 'wrong');
  expect(set).toBeDisabled();
  expect(screen.getByText(/Passwords don’t match/)).toBeVisible();
  enter('Confirm login password', password);
  fireEvent.click(set);
  await waitFor(() => expect(toggle()).toBeEnabled());
  expect(request).toHaveBeenLastCalledWith(
    { kind: 'set_web_password', login: { password } },
    'web_server',
  );
  expect(first).toHaveValue('');
  expect(screen.getByLabelText('Confirm login password')).toHaveValue('');
  expect(JSON.stringify(localStorage)).not.toContain(password);
  enter('Local proxy port', '8133');
  expect(toggle()).toBeDisabled();
  expect(screen.getByText(/Save your address changes/)).toBeVisible();
  enter('Local proxy port', '8132');
  expect(toggle()).not.toBeChecked();
  fireEvent.click(toggle());
  await screen.findByRole('button', { name: 'Copy login URL' });
  expect(toggle()).toBeChecked();
  expect(request).toHaveBeenLastCalledWith(
    { kind: 'enable_web_server', origin, local_port: 8132 },
    'web_server',
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Forget address' })).toBeDisabled(),
  );
  expect(screen.getByRole('textbox', { name: 'Local proxy port' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Copy login URL' }));
  await screen.findByText('Login URL copied.');
  expect(clipboard.writeText).toHaveBeenCalledWith(origin + '/');
  enter('New login password', password + '2');
  enter('Confirm login password', password + '2');
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  await screen.findByText(/Password changed. All browsers/);
  expect(toggle()).toBeChecked();
  fireEvent.click(toggle());
  await screen.findByText(/Web server off. All browsers/);
  expect(request).toHaveBeenLastCalledWith({ kind: 'disable_web_server' }, 'web_server');
  expect(toggle()).not.toBeChecked();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Forget address' })).toBeEnabled());
});

it('explains missing, insecure or unapproved addresses and never enables on a bind error', async () => {
  request.mockResolvedValueOnce(ready).mockRejectedValueOnce(new Error('Port already in use.'));
  const onAddressLock = vi.fn();
  const view = render(<WebServerSettings address={null} onAddressLock={onAddressLock} />);
  await screen.findByText('Change password');
  expect(screen.getByText(/Save a hostname/)).toBeVisible();
  expect(toggle()).toBeDisabled();
  view.rerender(
    <WebServerSettings address={{ ...address, port: '80' }} onAddressLock={onAddressLock} />,
  );
  expect(screen.getByText(/encrypted connection/)).toBeVisible();
  expect(toggle()).toBeDisabled();
  view.rerender(
    <WebServerSettings address={{ ...address, port: '8443' }} onAddressLock={onAddressLock} />,
  );
  expect(
    screen.getByText(/STILLHARBOUR_SHARING_ORIGIN=https:\/\/photos.example:8443/),
  ).toBeVisible();
  expect(toggle()).toBeDisabled();
  view.rerender(<WebServerSettings address={address} onAddressLock={onAddressLock} />);
  fireEvent.click(toggle());
  expect(await screen.findByRole('alert')).toHaveTextContent('Port already in use.');
  await waitFor(() => expect(toggle()).not.toBeChecked());
  expect(onAddressLock).toHaveBeenLastCalledWith(false);
});

it('allows recovery from a status error and stopping even when the saved address is gone', async () => {
  request
    .mockRejectedValueOnce(new Error('busy'))
    .mockResolvedValueOnce(on)
    .mockResolvedValueOnce(ready);
  render(<WebServerSettings address={null} onAddressLock={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry web server status' }));
  await waitFor(() => expect(toggle()).toBeChecked());
  fireEvent.click(toggle());
  await waitFor(() => expect(toggle()).not.toBeChecked());
  expect(toggle()).toBeDisabled();
});
