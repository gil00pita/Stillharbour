import { afterEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '../../test/render';
import { RelativeTime } from '@/components/RelativeTime';
import { formatScanDate } from '../../utils/format-scan-date';

const value = '2026-12-16T16:54:46.656Z';
afterEach(() => {
  vi.useRealTimers();
});

it('updates at the next minute and keeps the local date available on hover', () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(value) + 59_000);
  render(<RelativeTime value={value} />);
  const time = screen.getByText('just now');
  expect(time).toHaveAttribute('datetime', value);
  expect(time).toHaveAttribute('title', formatScanDate(value));
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(time).toHaveTextContent('1 min ago');
  act(() => {
    vi.advanceTimersByTime(4 * 60_000);
  });
  expect(time).toHaveTextContent('5 min ago');
});

it.each([
  [120, '2 hr ago'],
  [1440, '1 day ago'],
  [2880, '2 days ago'],
  [-5, 'in 5 min'],
] as const)('shows a difference of %i minutes as %s', (minutes, label) => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(value) + minutes * 60_000);
  render(<RelativeTime value={value} />);
  expect(screen.getByText(label)).toBeVisible();
});

it('keeps invalid dates unknown', () => {
  render(<RelativeTime value="invalid" />);
  expect(screen.getByText('Unknown date')).toBeVisible();
});
