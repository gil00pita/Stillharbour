import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../test/render';
import { BackupScreen } from '@/components/BackupScreen';
import type { LibraryStatus } from '../../bindings';

vi.mock('@/components/SnapshotWorkflow', () => ({
  SnapshotWorkflow: ({ restoreOnly, catalogId }: { restoreOnly: boolean; catalogId: string }) => (
    <section aria-label={restoreOnly ? 'Recovery workflow' : 'Snapshot workflow'}>
      {catalogId}
    </section>
  ),
}));
vi.mock('@/components/SyncScreen', () => ({
  SyncScreen: () => <section aria-label="Comparison workflow" />,
}));

const status = {
  roots: [{ id: '1', label: 'Family', availability: 'offline', displayPath: '\\\\?\\D:\\Family' }],
  jobs: [],
} as unknown as LibraryStatus;

it('opens a passive overview and explains unavailable pairing without starting any workflow', async () => {
  const { rerender } = render(<BackupScreen status={status} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Backup' })).toBeVisible();
  expect(await screen.findByText('Family')).toBeVisible();
  expect(screen.getByText('D:\\Family')).toBeVisible();
  expect(screen.getByText('offline')).toBeVisible();
  expect(screen.queryByRole('region', { hidden: true })).not.toBeInTheDocument();
  rerender(<BackupScreen page="Devices" status={status} />);
  expect(await screen.findByText('Add a hostname for mobile backup')).toBeVisible();
  expect(screen.queryByRole('region', { hidden: true })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /pair|add device/i })).not.toBeInTheDocument();
});

it('opens only the selected workflow and moves focus from an overview shortcut to its tab', async () => {
  render(<BackupScreen status={status} catalogId="fixture" />);
  fireEvent.click(await screen.findByRole('button', { name: /Backups/ }));
  expect(await screen.findByRole('tab', { name: 'Backups' })).toHaveFocus();
  for (const [tab, name] of [
    ['Backups', 'Snapshot workflow'],
    ['Restore', 'Recovery workflow'],
  ] as const) {
    fireEvent.click(screen.getByRole('tab', { name: tab }));
    expect(await screen.findByRole('region', { name })).toHaveTextContent('fixture');
    expect(screen.getAllByRole('region', { hidden: true })).toHaveLength(1);
  }
});
it('opens comparisons directly', () => {
  render(<BackupScreen page="Folder Sync" status={status} />);
  expect(screen.getByRole('region', { name: 'Comparison workflow' })).toBeVisible();
  expect(screen.queryByRole('tab')).toBeNull();
});
