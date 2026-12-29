import { afterEach, expect, it } from 'vitest';
import { fireEvent, render, screen } from '../../test/render';
import { readSetup, saveSetup, validPort } from '@/utils/setup-preferences';
import { DevicePreferences } from '@/components/MobileSetup';

afterEach(() => localStorage.clear());

it('preserves a previous custom HTTPS port and switches between clean addresses', async () => {
  const catalog = 'generated';
  saveSetup(catalog, {
    ...readSetup(catalog),
    mobile: { provider: 'custom', hostname: 'photos.example', port: '8443' },
  });
  const view = render(<DevicePreferences catalogId={catalog} />);
  expect(screen.getByRole('radio', { name: 'Custom port' })).toBeChecked();
  expect(screen.getByText('https://photos.example:8443')).toBeVisible();
  const port = screen.getByRole('textbox', { name: 'Port' });
  for (const [value, url] of [
    ['443', 'https://photos.example'],
    ['4433', 'https://photos.example:4433'],
    ['80', 'http://photos.example'],
    ['8080', 'https://photos.example:8080'],
  ] as const) {
    fireEvent.change(port, { target: { value } });
    expect(screen.getByText(url)).toBeVisible();
  }
  fireEvent.click(screen.getByText('HTTPS (443)'));
  expect(await screen.findByText('https://photos.example')).toBeVisible();
  expect(screen.queryByRole('textbox', { name: 'Port' })).toBeNull();
  fireEvent.click(screen.getByText('HTTP (80)'));
  expect(await screen.findByText('http://photos.example')).toBeVisible();
  expect(screen.getByText(/HTTP is unencrypted/)).toBeVisible();
  fireEvent.click(screen.getByText('Custom port'));
  expect(await screen.findByRole('textbox', { name: 'Port' })).toHaveValue('8080');
  fireEvent.click(screen.getByText('HTTP (80)'));
  await screen.findByText('http://photos.example');
  fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
  view.unmount();
  render(<DevicePreferences catalogId={catalog} />);
  expect(screen.getByRole('radio', { name: 'HTTP (80)' })).toBeChecked();
  expect(screen.getByText('http://photos.example')).toBeVisible();
  fireEvent.click(screen.getByText('Forget address'));
  expect(screen.getByRole('radio', { name: 'HTTPS (443)' })).toBeChecked();
  expect(screen.getByRole('textbox', { name: 'Hostname' })).toHaveValue('');
});

it('saves a separate loopback port per catalog without changing the public URL', async () => {
  const catalog = 'generated';
  saveSetup(catalog, {
    ...readSetup(catalog),
    mobile: { provider: 'custom', hostname: 'xyz.example', port: '443' },
  });
  const view = render(<DevicePreferences catalogId={catalog} />);
  const local = screen.getByRole('textbox', { name: 'Local proxy port' });
  const save = screen.getByRole('button', { name: 'Save address' });
  expect(local).toHaveValue('47831');
  for (const value of ['', '0', '80', '443', '1023', '08132', '65536', '33/4']) {
    fireEvent.change(local, { target: { value } });
    expect(save).toBeDisabled();
    expect(screen.getByText('https://xyz.example')).toBeVisible();
    expect(local).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/^http:\/\/127\.0\.0\.1:/)).toBeNull();
  }
  fireEvent.change(local, { target: { value: '8132' } });
  expect(screen.getByText('http://127.0.0.1:8132')).toBeVisible();
  expect(screen.getByText('https://xyz.example')).toBeVisible();
  fireEvent.click(screen.getByText('Custom port'));
  expect(await screen.findByText('https://xyz.example:8443')).toBeVisible();
  expect(local).toHaveValue('8132');
  fireEvent.click(screen.getByText('HTTPS (443)'));
  await screen.findByText('https://xyz.example');
  fireEvent.click(save);
  expect(readSetup(catalog).mobile).toMatchObject({ port: '443', localPort: '8132' });
  expect(readSetup('other').mobile).toBeNull();
  view.unmount();
  render(<DevicePreferences catalogId={catalog} />);
  expect(screen.getByRole('textbox', { name: 'Local proxy port' })).toHaveValue('8132');
  fireEvent.click(screen.getByText('Forget address'));
  expect(screen.getByRole('textbox', { name: 'Local proxy port' })).toHaveValue('47831');
});

it('allows only the two standard web ports and canonical high ports', () => {
  for (const port of ['80', '443', '1024', '65535']) expect(validPort(port)).toBe(true);
  for (const port of [
    '',
    '0',
    '22',
    '080',
    '0443',
    '1023',
    '65536',
    '+443',
    '80/path',
    ' 80',
    '8.0',
    '1e4',
  ])
    expect(validPort(port)).toBe(false);
});
