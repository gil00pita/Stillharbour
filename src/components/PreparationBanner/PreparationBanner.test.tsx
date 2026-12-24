import { act, fireEvent, render, screen, waitFor } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import type { LibraryRoot, LibraryStatus, ScanJob } from '../../bindings';
import { library } from '../../ipc';
import { defaultFilter } from '../../library/model';
import { PreparationBanner } from '@/components/PreparationBanner';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  library: vi.fn(),
}));
const root: LibraryRoot = {
  id: 'generated-root',
  label: 'Generated photos',
  displayPath: '/fixture',
  mode: 'referenced',
  isBase: true,
  availability: 'scanning',
  filter: defaultFilter,
  lastScan: null,
  fileCount: 20,
  preparingPreviews: true,
};
const scan: ScanJob = {
  id: 'scan',
  rootId: root.id,
  state: 'running',
  discovered: 20,
  indexed: 20,
  skipped: 0,
  errors: 0,
  message: 'Indexing',
  startedAt: '2026-10-30',
};
const status: LibraryStatus = {
  roots: [root],
  jobs: [scan],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const showIssues = vi.fn();
const refresh = vi.fn(async () => {});
beforeEach(() => {
  showIssues.mockClear();
  vi.mocked(library).mockReset().mockResolvedValue({ kind: 'done' });
  refresh.mockReset().mockResolvedValue();
});

it('keeps discovery indeterminate even when every found file is indexed', () => {
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={status}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByText('20 files scanned')).toBeVisible();
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  expect(screen.getByRole('progressbar')).toHaveAccessibleDescription(
    'Scanning · total files not yet known',
  );
  expect(screen.getByText('Scanning · total files not yet known')).not.toBeVisible();
  expect(screen.queryByText('Generated photos')).not.toBeInTheDocument();
  expect(screen.queryByText(/0 remaining/)).not.toBeInTheDocument();
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...scan, discovered: 27 }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByText('27 files scanned')).toBeVisible();
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
});

it('places a live issue count before icon-only pause and stop, and opens the displayed scan', () => {
  const active = { ...scan, id: 'active-scan', errors: 47 };
  const previews = { ...scan, id: 'previews', kind: 'thumbnails' as const, errors: 9 };
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [previews, active] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  const issues = screen.getByRole('button', { name: 'View 47 scan issues in Activity' });
  const pause = screen.getByRole('button', { name: 'Pause scan' });
  const stop = screen.getByRole('button', { name: 'Stop scan' });
  expect(screen.getAllByRole('button').slice(0, 3)).toEqual([issues, pause, stop]);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 2 tasks' }));
  expect(screen.getByRole('button', { name: 'Cancel thumbnails' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'View 9 thumbnail issues in Activity' }));
  expect(showIssues).toHaveBeenCalledWith(previews.id);
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
  expect(screen.queryByRole('button', { name: 'Cancel thumbnails' })).not.toBeInTheDocument();
  expect(issues).toHaveTextContent(/^47$/);
  expect(screen.queryByText(/Details in Activity/)).not.toBeInTheDocument();
  for (const control of [pause, stop]) {
    expect(control.textContent).toBe('');
    expect(control).toHaveAttribute('title', control.getAttribute('aria-label'));
    expect(control.querySelector('svg')).toBeInTheDocument();
  }
  fireEvent.click(issues);
  expect(showIssues).toHaveBeenCalledWith(active.id);
  expect(library).not.toHaveBeenCalled();
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={status}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.queryByRole('button', { name: /issues in Activity/ })).not.toBeInTheDocument();
});

it('shows actual processed previews after inventory, including unavailable outcomes', () => {
  const job = {
    ...scan,
    kind: 'thumbnails' as const,
    discovered: 100,
    indexed: 20,
    skipped: 15,
    errors: 5,
    message: 'About 1 hour and 1 minute remaining',
  };
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [job] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  expect(screen.getByText('40 previews processed')).toBeVisible();
  expect(screen.getByText('40% complete · About 1 hour and 1 minute remaining')).toBeVisible();
  const issues = screen.getByRole('button', { name: 'View 5 thumbnail issues in Activity' });
  expect(issues).toHaveTextContent('5');
  fireEvent.click(issues);
  expect(showIssues).toHaveBeenCalledWith(job.id);
  expect(library).not.toHaveBeenCalled();
  expect(screen.getByRole('progressbar')).toHaveAccessibleDescription(
    'Preparing thumbnails · 40 of 100 · 40%',
  );
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...job, discovered: 0, indexed: 0, skipped: 0, errors: 0 }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  expect(screen.queryByText(/0 remaining/)).not.toBeInTheDocument();
  expect(screen.getByText('0 previews processed')).toBeVisible();
});

it('keeps queued inventory indeterminate and stop requests disabled until confirmed', () => {
  const job = { ...scan, kind: 'thumbnails' as const, state: 'queued' as const };
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [job] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByText('Previews queued')).toBeVisible();
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...job, state: 'cancel_requested' }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByRole('button', { name: 'Stopping…' })).toBeDisabled();
  expect(screen.getByRole('progressbar')).toHaveAccessibleDescription(
    'Stopping thumbnail generation…',
  );
});

it('cancels with the native ID and resumes a paused library explicitly', async () => {
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={status}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Stop scan' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'cancel', job_id: 'scan' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...scan, state: 'canceled' }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Resume previews' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'generate_thumbnails', root_id: root.id }),
  );
});

it('retains failures, suppresses stale errors after changing folders and hides after completion', async () => {
  let reject: ((reason: Error) => void) | undefined;
  vi.mocked(library).mockImplementation(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [] }}
      rootId={root.id}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Resume previews' }));
  const other = { ...root, id: 'other', label: 'Another folder' };
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, roots: [other], jobs: [] }}
      rootId={other.id}
      onRefresh={refresh}
    />,
  );
  await act(async () => {
    reject?.(new Error('Old folder failed'));
  });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  vi.mocked(library).mockRejectedValue(new Error('Folder offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Resume previews' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Folder offline');
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, roots: [{ ...other, preparingPreviews: false }], jobs: [] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.queryByRole('region', { name: 'Library preparation' })).not.toBeInTheDocument();
});

it('pauses discovery and resumes the same job without starting a new scan', async () => {
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={status}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pause scan' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'pause', job_id: 'scan' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...scan, state: 'paused' }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Resume job' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'resume', job_id: 'scan' }));
});

it('keeps thumbnail pause pending until acknowledgement and resumes the same job', async () => {
  const thumbnail: ScanJob = {
    ...scan,
    id: 'held-preview-job',
    kind: 'thumbnails',
    totalFiles: 20,
    processedFiles: 0,
    indexed: 0,
  };
  const { rerender } = render(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [thumbnail] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Pause previews' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'pause', job_id: thumbnail.id }),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...thumbnail, state: 'pause_requested' }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByRole('button', { name: 'Pausing…' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Resume previews' })).not.toBeInTheDocument();
  rerender(
    <PreparationBanner
      onShowIssues={showIssues}
      status={{ ...status, jobs: [{ ...thumbnail, state: 'paused' }] }}
      rootId={null}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByText('Preparation paused')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Resume job' }));
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'resume', job_id: thumbnail.id }),
  );
  expect(vi.mocked(library).mock.calls.map(([request]) => request)).toEqual([
    { kind: 'pause', job_id: thumbnail.id },
    { kind: 'resume', job_id: thumbnail.id },
  ]);
});
