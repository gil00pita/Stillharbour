import { render, screen } from '../../test/render';
import { describe, expect, it } from 'vitest';
import type { ScanJob } from '../../bindings';
import { ScanJobProgress } from '@/components/ScanJobProgress';

const job: ScanJob = {
  id: 'generated-scan',
  rootId: 'generated-root',
  state: 'running',
  discovered: 20,
  indexed: 20,
  skipped: 0,
  errors: 0,
  message: 'Indexing files; originals unchanged',
  startedAt: '2026-10-27',
};

describe('scan job progress', () => {
  it.each(['scan', 'thumbnails'] as const)(
    'keeps queued %s progress still until work starts',
    (kind) => {
      const waiting = { ...job, kind, state: 'queued', totalFiles: 20 };
      const { rerender } = render(<ScanJobProgress job={waiting} label="Library" />);
      const track = screen.getByRole('progressbar');
      expect(track).toHaveAccessibleDescription(/queued$/);
      expect(track).not.toHaveAttribute('aria-valuenow');
      expect(track).not.toHaveClass('is-active');
      expect(track.querySelector('.job-progress-fill')).toBeNull();
      rerender(
        <ScanJobProgress
          job={{ ...job, kind, state: 'running', discovered: 0, indexed: 0 }}
          label="Library"
        />,
      );
      expect(screen.getByRole('progressbar')).toHaveClass('is-active');
    },
  );
  it('does not claim a percentage while discovery can still find more files', () => {
    const { rerender } = render(<ScanJobProgress job={job} label="Generated library" />);
    const progress = screen.getByRole('progressbar', {
      name: 'Scan progress for Generated library',
    });
    expect(progress).not.toHaveAttribute('aria-valuenow');
    expect(progress).toHaveAccessibleDescription('Scanning · total files not yet known');
    rerender(<ScanJobProgress job={{ ...job, discovered: 50 }} label="Generated library" />);
    expect(progress).not.toHaveAttribute('aria-valuenow');
  });
  it('keeps cancellation pending until the backend confirms it stopped', () => {
    const { rerender } = render(
      <ScanJobProgress job={{ ...job, state: 'cancel_requested' }} label="Library" />,
    );
    expect(screen.getByRole('progressbar')).toHaveAccessibleDescription('Stopping scan…');
    rerender(<ScanJobProgress job={{ ...job, state: 'canceled' }} label="Library" />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText('Scan canceled')).toBeVisible();
  });
  it('shows completion only when the backend reports completed, even for an empty scan', () => {
    render(
      <ScanJobProgress
        job={{ ...job, state: 'completed', discovered: 0, indexed: 0 }}
        label="Library"
      />,
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar')).toHaveAccessibleDescription('Scan complete');
  });
  it.each([
    ['partial', 'Scan finished with issues'],
    ['interrupted', 'Scan interrupted'],
    ['failed', 'Scan failed'],
  ])('never presents %s as ongoing or successfully completed', (state, description) => {
    render(<ScanJobProgress job={{ ...job, state }} label="Library" />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(description)).toBeVisible();
  });
});

it('uses a known thumbnail inventory and includes cached and unavailable items in progress', () => {
  const { rerender } = render(
    <ScanJobProgress
      job={{ ...job, kind: 'thumbnails', discovered: 100, indexed: 20, skipped: 15, errors: 5 }}
      label="Library"
    />,
  );
  expect(
    screen.getByRole('progressbar', { name: 'Thumbnail progress for Library' }),
  ).toHaveAttribute('aria-valuenow', '40');
  expect(screen.getByText('Preparing thumbnails · 40 of 100 · 40%')).toBeVisible();
  rerender(
    <ScanJobProgress job={{ ...job, kind: 'thumbnails', state: 'queued' }} label="Library" />,
  );
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  rerender(
    <ScanJobProgress job={{ ...job, kind: 'thumbnails', state: 'partial' }} label="Library" />,
  );
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.getByText('Thumbnails finished with unavailable items')).toBeVisible();
});

it('shows inventory progress and waits for confirmed completion if the directory grows', () => {
  const { rerender } = render(
    <ScanJobProgress job={{ ...job, totalFiles: 10, processedFiles: 4 }} label="Library" />,
  );
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  rerender(
    <ScanJobProgress job={{ ...job, totalFiles: 10, processedFiles: 12 }} label="Library" />,
  );
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '99');
  rerender(
    <ScanJobProgress
      job={{ ...job, totalFiles: 10, processedFiles: 4, state: 'paused' }}
      label="Library"
    />,
  );
  expect(screen.getByRole('progressbar')).toHaveAccessibleDescription('Scan paused');
});
