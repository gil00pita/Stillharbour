import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '../../test/render';
import { IntegrityFindings } from '@/components/IntegrityFindings';
import { member } from '../DuplicateStudio/fixtures';
it('separates a changed baseline and offline presence from untested content without claiming damage', () => {
  render(
    <IntegrityFindings
      rows={[
        member('changed', { checksum: 'changed_since_baseline' }),
        member('offline', { inventory: 'offline' }),
        member('unchecked'),
      ]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Needs attention' }));
  expect(screen.getByRole('rowheader', { name: /changed.png/ })).toBeVisible();
  expect(screen.getByRole('rowheader', { name: /offline.png/ })).toBeVisible();
  expect(screen.queryByRole('rowheader', { name: /unchecked.png/ })).not.toBeInTheDocument();
  expect(screen.getByText(/It does not prove damage/)).toBeVisible();
  expect(screen.getByText(/Reconnect the library/)).toBeVisible();
  expect(screen.getByText(/Compare it with a separate backup/)).toBeVisible();
});

it('keeps unchecked results distinct from a clean bill of health', () => {
  render(<IntegrityFindings rows={[member('unchecked')]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Needs attention' }));
  expect(screen.getByRole('status')).toHaveTextContent(/All findings to see unchecked files/);
});
