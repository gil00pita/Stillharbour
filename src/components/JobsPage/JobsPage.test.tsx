import { act, fireEvent, render, screen, waitFor, within } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import type { JobDetailEntry, LibraryStatus, ScanJob } from '../../bindings';
import { library, libraryData } from '../../ipc';
import { JobsPage } from '@/components/JobsPage';
import { defaultFilter } from '../../library/model';

vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  library: vi.fn(),
  libraryData: vi.fn(),
}));
const job: ScanJob = {
  id: 'fixture-job',
  rootId: 'fixture-root',
  state: 'running',
  discovered: 40,
  indexed: 12,
  skipped: 1,
  errors: 2,
  message: 'Reading originals',
  startedAt: '2026-10-28',
};
const status: LibraryStatus = {
  roots: [],
  jobs: [job],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const refresh = vi.fn<() => Promise<void>>();
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(library).mockReset().mockResolvedValue({ kind: 'done' });
  vi.mocked(libraryData).mockReset();
  refresh.mockReset().mockResolvedValue();
});
function open() {
  return screen.getByRole('region', { name: 'Jobs' });
}
it('includes durable generated organization jobs without exposing a replay control', async () => {
  render(
    <JobsPage
      status={{
        ...status,
        jobs: [],
        originalJobs: [
          {
            id: 'organization',
            planId: 'plan',
            sourceRootId: 'root',
            kind: 'undo',
            state: 'needs_recovery',
            totalMoves: 10,
            verifiedMoves: 0,
            startedAt: 'now',
            updatedAt: 'now',
            message: 'Inspect current files; approval was not restored.',
            generatedFixtureOnly: true,
          },
        ],
      }}
      onRefresh={refresh}
    />,
  );
  const panel = open();
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  expect(
    await within(panel).findByText('Undo organization · Generated fixture'),
  ).toBeInTheDocument();
  expect(within(panel).getByText('Needs recovery review')).toBeInTheDocument();
  expect(
    within(panel).queryByRole('button', { name: /resume|retry|start/i }),
  ).not.toBeInTheDocument();
  expect(library).not.toHaveBeenCalled();
});

it('lists every active job with truthful counts and stopping state; keeps history secondary', async () => {
  render(
    <JobsPage
      status={{
        ...status,
        jobs: [
          job,
          { ...job, id: 'stopping', state: 'cancel_requested' },
          { ...job, id: 'done', state: 'completed' },
        ],
      }}
      onRefresh={refresh}
    />,
  );
  expect(screen.getByText('2 running jobs')).toBeVisible();
  const panel = open();
  expect(
    within(panel)
      .getAllByRole('progressbar')
      .filter((bar) => !bar.hasAttribute('aria-valuenow')),
  ).toHaveLength(2);
  expect(within(panel).getByText('Stopping scan…')).toBeVisible();
  expect(within(panel).getByRole('button', { name: 'Stopping…' })).toBeDisabled();
  expect(within(panel).getAllByText('40 found · 12 indexed · 1 skipped · 2 issues')).toHaveLength(
    2,
  );
  expect(within(panel).queryByText('Scan complete')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  expect(await within(panel).findByText('Scan complete')).toBeVisible();
});
it('distinguishes connecting from no jobs, and moves completed work to history without navigation', () => {
  const { rerender } = render(<JobsPage status={null} onRefresh={refresh} />);
  const panel = open();
  expect(within(panel).getByText('Connecting to jobs…')).toBeVisible();
  rerender(<JobsPage status={status} onRefresh={refresh} />);
  expect(within(panel).getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  rerender(
    <JobsPage status={{ ...status, jobs: [{ ...job, state: 'completed' }] }} onRefresh={refresh} />,
  );
  expect(within(panel).getByText('No running jobs.')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Jobs' })).toBeVisible();
});
it('focuses its heading and stays open on Escape or outside interaction without a Back button', () => {
  render(
    <>
      <JobsPage status={status} onRefresh={refresh} />
      <button>Other navigation</button>
    </>,
  );
  expect(screen.getByRole('heading', { name: 'Jobs' })).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Other navigation' }));
  expect(screen.getByRole('region', { name: 'Jobs' })).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back from Jobs' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Generate Thumbnails' })).toBeDisabled();
});
it('cancels by validated job identity, refreshes status and exposes native failures without fake success', async () => {
  render(<JobsPage status={status} onRefresh={refresh} />);
  open();
  vi.mocked(library).mockRejectedValueOnce(new Error('Scan could not be stopped. Try again.'));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel scan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Scan could not be stopped');
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel scan' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(library).toHaveBeenLastCalledWith({ kind: 'cancel', job_id: job.id });
});
it('loads issue details lazily, renders them as text and handles failure', async () => {
  vi.mocked(libraryData).mockRejectedValueOnce(new Error('Details unavailable.'));
  render(<JobsPage status={status} onRefresh={refresh} />);
  open();
  expect(libraryData).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Details unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Hide details' }));
  const entry = {
    kind: 'issue',
    path: '<script>untrusted</script>',
    message: 'Cannot read',
  } as const;
  vi.mocked(libraryData).mockResolvedValueOnce({ job, entries: [entry, entry] });
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(await screen.findByText('<script>untrusted</script>')).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(libraryData).toHaveBeenCalledWith({ kind: 'job_details', job_id: job.id }, 'job_details');
});

const mixedDetails: JobDetailEntry[] = [
  { kind: 'skipped', path: 'Issue.jpg', message: 'Outside date range' },
  { kind: 'issue', path: 'Skipped.jpg', message: 'Cannot read file' },
  { kind: 'skipped_with_issue', path: 'Cloud.jpg', message: 'Unavailable placeholder' },
];

it.each(['running', 'partial'])(
  'filters %s scan details locally and shows overlapping entries once',
  async (state) => {
    const scan = { ...job, state };
    vi.mocked(libraryData).mockResolvedValue({ job: scan, entries: mixedDetails });
    render(<JobsPage status={{ ...status, jobs: [scan] }} onRefresh={refresh} />);
    if (state === 'partial') fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
    const group = within(await screen.findByRole('radiogroup', { name: 'Filter details' }));
    expect(group.getByRole('radio', { name: 'All' })).toBeChecked();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(group.getByRole('radio', { name: 'Skipped' }));
    expect(await screen.findByText('2 of 3 entries')).toBeVisible();
    expect(screen.getByText('Issue.jpg')).toBeVisible();
    expect(screen.queryByText('Skipped.jpg')).not.toBeInTheDocument();
    expect(screen.getByText('Cloud.jpg')).toBeVisible();
    fireEvent.click(group.getByRole('radio', { name: 'Issues' }));
    expect(await screen.findByText('Skipped.jpg')).toBeVisible();
    expect(screen.queryByText('Issue.jpg')).not.toBeInTheDocument();
    expect(screen.getByText('Cloud.jpg')).toBeVisible();
    fireEvent.click(group.getByRole('radio', { name: 'All' }));
    expect(await screen.findByText('3 entries')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(libraryData).toHaveBeenCalledOnce();
    expect(library).not.toHaveBeenCalled();
  },
);

it('opens only the requested issues, follows completion and releases the shortcut on tab change', async () => {
  const other = { ...job, id: 'other' };
  const finished = { ...job, state: 'partial' };
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ job, entries: mixedDetails })
    .mockResolvedValueOnce({ job: finished, entries: mixedDetails });
  const view = (target: ScanJob) => (
    <JobsPage
      initialIssueJobId={target.id}
      status={{ ...status, jobs: [other, target] }}
      onRefresh={refresh}
    />
  );
  const { rerender } = render(view(job));
  expect(await screen.findByRole('radio', { name: 'Issues' })).toBeChecked();
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Issues' })).toHaveFocus());
  expect(screen.getByRole('tab', { name: 'Current Jobs' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.queryByText('Issue.jpg')).not.toBeInTheDocument();
  expect(screen.getByText('Skipped.jpg')).toBeVisible();
  expect(screen.getByText('Cloud.jpg')).toBeVisible();
  expect(libraryData).toHaveBeenCalledExactlyOnceWith(
    { kind: 'job_details', job_id: job.id },
    'job_details',
  );
  rerender(view(finished));
  expect(await screen.findByRole('button', { name: 'Retry scan' })).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'Past Jobs' })).toHaveAttribute('aria-selected', 'true'),
  );
  expect(await screen.findByRole('radio', { name: 'Issues' })).toBeChecked();
  fireEvent.click(screen.getByRole('tab', { name: 'Current Jobs' }));
  expect(await screen.findByRole('button', { name: 'Details' })).toBeVisible();
  expect(screen.queryByRole('group', { name: 'Job details' })).not.toBeInTheDocument();
  expect(library).not.toHaveBeenCalled();
});

it('opens thumbnail issues that finished before Jobs mounted without showing scan filters', async () => {
  const thumbnail = { ...job, kind: 'thumbnails', state: 'partial' } as const;
  vi.mocked(libraryData).mockResolvedValue({ job: thumbnail, entries: [mixedDetails[1]!] });
  render(
    <JobsPage
      initialIssueJobId={thumbnail.id}
      status={{ ...status, jobs: [thumbnail] }}
      onRefresh={refresh}
    />,
  );
  expect(await screen.findByText('Cannot read file')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Past Jobs' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('group', { name: 'Job details' })).toHaveFocus());
});

it('keeps filters independent when two jobs are expanded', async () => {
  const other = { ...job, id: 'other', rootId: 'other-root' };
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ job, entries: mixedDetails })
    .mockResolvedValueOnce({ job: other, entries: mixedDetails });
  render(<JobsPage status={{ ...status, jobs: [job, other] }} onRefresh={refresh} />);
  for (const button of screen.getAllByRole('button', { name: 'Details' })) fireEvent.click(button);
  await waitFor(() => expect(screen.getAllByRole('radiogroup')).toHaveLength(2));
  const groups = screen.getAllByRole('radiogroup', { name: 'Filter details' });
  fireEvent.click(within(groups[0]!).getByRole('radio', { name: 'Issues' }));
  expect(await screen.findByText('2 of 3 entries')).toBeVisible();
  expect(within(groups[1]!).getByRole('radio', { name: 'All' })).toBeChecked();
  expect(screen.getByText('3 entries')).toBeVisible();
});

it('keeps the selected filter on refresh and distinguishes empty results from the job totals', async () => {
  const entries = Array.from({ length: 200 }, (_, index) => ({
    ...mixedDetails[0]!,
    path: String(index),
  }));
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ job, entries })
    .mockResolvedValueOnce({ job, entries: mixedDetails });
  const { rerender } = render(<JobsPage status={status} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Issues' }));
  expect(await screen.findByText('No issues in the saved details.')).toBeVisible();
  expect(screen.getByText(/Only the first 200 entries/)).toBeVisible();
  rerender(<JobsPage status={{ ...status, jobs: [{ ...job, errors: 3 }] }} onRefresh={refresh} />);
  expect(await screen.findByText('2 of 3 entries')).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Issues' })).toBeChecked();
  expect(screen.queryByText('Issue.jpg')).not.toBeInTheDocument();
});

it('does not present cached thumbnails as skipped files', async () => {
  const thumbnails = { ...job, kind: 'thumbnails' } as const;
  vi.mocked(libraryData).mockResolvedValueOnce({ job: thumbnails, entries: [] });
  render(<JobsPage status={{ ...status, jobs: [thumbnails] }} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(await screen.findByText('No issues in the saved details.')).toBeVisible();
  expect(screen.queryByRole('radio', { name: 'Skipped' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  expect(screen.getByText(/retry from Past Jobs/)).toBeVisible();
});

it.each(['scan', 'thumbnails'] as const)(
  'retries a finished %s from its issue details once and follows the job',
  async (kind) => {
    const original = { ...job, kind, state: 'partial' };
    const next = { ...original, id: 'retry', state: 'queued' };
    let accept!: (value: ScanJob) => void;
    vi.mocked(libraryData)
      .mockResolvedValueOnce({
        job: original,
        entries: mixedDetails.filter((entry) => entry.kind === 'issue'),
      })
      .mockImplementationOnce(
        () =>
          new Promise<ScanJob>((resolve) => {
            accept = resolve;
          }),
      );
    const { rerender } = render(
      <JobsPage status={{ ...status, jobs: [original] }} onRefresh={refresh} />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
    const details = within(screen.getByRole('group', { name: 'Job details' }));
    if (kind === 'scan') fireEvent.click(await details.findByRole('radio', { name: 'Issues' }));
    const button = await details.findByRole('button', { name: `Retry ${kind}` });
    expect(screen.getAllByRole('button', { name: /Retry/ })).toHaveLength(1);
    expect(details.getByText(kind === 'scan' ? /whole library/ : /cached previews/)).toBeVisible();
    fireEvent.click(button);
    expect(details.getByRole('button', { name: 'Retrying…' })).toBeDisabled();
    fireEvent.click(button);
    expect(libraryData).toHaveBeenCalledTimes(2);
    expect(libraryData).toHaveBeenLastCalledWith({ kind: 'retry', job_id: original.id }, 'job');
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => accept(next));
    expect(refresh).toHaveBeenCalledOnce();
    const current = screen.getByRole('tab', { name: 'Current Jobs' });
    await waitFor(() => expect(current).toHaveAttribute('aria-selected', 'true'));
    expect(current).toHaveFocus();
    rerender(
      <JobsPage
        status={{ ...status, jobs: [{ ...next, state: 'completed' }, original] }}
        onRefresh={refresh}
      />,
    );
    expect(await screen.findByText(/retry has finished/)).toBeVisible();
  },
);

it('keeps issue details open and allows another retry after native refusal', async () => {
  const original = { ...job, state: 'partial' };
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ job: original, entries: mixedDetails })
    .mockRejectedValueOnce(new Error('Reconnect the library.'))
    .mockResolvedValueOnce({ ...job, id: 'retry' });
  render(<JobsPage status={{ ...status, jobs: [original] }} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Issues' }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry scan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Reconnect the library.');
  expect(screen.getByRole('radio', { name: 'Issues' })).toBeChecked();
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry scan' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
});

it('distinguishes an accepted retry from a failed status refresh', async () => {
  const original = { ...job, state: 'partial' };
  vi.mocked(libraryData)
    .mockResolvedValueOnce({ job: original, entries: mixedDetails })
    .mockResolvedValueOnce({ ...job, id: 'retry' });
  refresh.mockRejectedValueOnce(new Error('Catalog is busy.'));
  render(<JobsPage status={{ ...status, jobs: [original] }} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  const details = within(screen.getByRole('group', { name: 'Job details' }));
  fireEvent.click(await details.findByRole('button', { name: 'Retry scan' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Retry accepted, but Jobs could not refresh. Catalog is busy.',
  );
  expect(libraryData).toHaveBeenCalledTimes(2);
});

it('keeps a full rescan available outside details when every entry was intentionally skipped', async () => {
  const original = { ...job, state: 'completed', errors: 0 };
  vi.mocked(libraryData).mockResolvedValueOnce({
    job: original,
    entries: [{ kind: 'skipped', path: '.hidden.png', message: 'Hidden file excluded' }],
  });
  render(<JobsPage status={{ ...status, jobs: [original] }} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  const details = within(screen.getByRole('group', { name: 'Job details' }));
  expect(await details.findByText('.hidden.png')).toBeVisible();
  expect(details.queryByRole('button', { name: 'Retry scan' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retry scan' })).toBeEnabled();
});

it('starts a separate thumbnail job for a selected saved library and exposes thumbnail cancellation', async () => {
  render(
    <JobsPage
      status={{
        ...status,
        roots: [
          {
            id: 'fixture-root',
            label: 'Generated library',
            displayPath: '/generated',
            mode: 'referenced',
            isBase: true,
            availability: 'online',
            filter: defaultFilter,
            lastScan: null,
            fileCount: 40,
          },
        ],
        jobs: [{ ...job, kind: 'thumbnails', state: 'queued' }],
      }}
      onRefresh={refresh}
    />,
  );
  open();
  act(() => screen.getByRole('button', { name: 'Generate Thumbnails' }).focus());
  fireEvent.keyDown(screen.getByRole('button', { name: 'Generate Thumbnails' }), {
    key: 'ArrowDown',
  });
  expect(library).not.toHaveBeenCalled();
  const item = await screen.findByRole('menuitem', { name: 'Generated library' });
  await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Enter' });
  await waitFor(() =>
    expect(library).toHaveBeenCalledWith({ kind: 'generate_thumbnails', root_id: 'fixture-root' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cancel thumbnails' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'cancel', job_id: job.id }));
});

it('shows and cancels a durable inspection outside its results screen', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_cancel')
      return {
        id: 'inspection',
        input: { rootIds: ['root'], scope: 'all_eligible_files', task: { kind: 'storage' } },
        state: 'cancel_requested',
        startedAt: '2026-11-01',
        updatedAt: '2026-11-01',
        finishedAt: null,
        filesObserved: 5,
        filesChecked: 2,
        bytesRead: '100',
        issues: 0,
        limited: false,
        message: 'Stopping inspection',
      };
    if (request.kind === 'changes') return { changes: [], nextBefore: null };
    throw new Error('Unexpected request');
  });
  render(
    <JobsPage
      status={{
        ...status,
        jobs: [],
        inspectionJobs: [
          {
            id: 'inspection',
            input: { rootIds: ['root'], scope: 'all_eligible_files', task: { kind: 'storage' } },
            state: 'running',
            startedAt: '2026-11-01',
            updatedAt: '2026-11-01',
            finishedAt: null,
            filesObserved: 5,
            filesChecked: 2,
            bytesRead: '100',
            issues: 0,
            limited: false,
            message: 'Inspecting generated files',
          },
        ],
      }}
      onRefresh={refresh}
    />,
  );
  const panel = open();
  expect(within(panel).getByText('Inspecting generated files')).toBeVisible();
  fireEvent.click(within(panel).getByRole('button', { name: 'Cancel inspection' }));
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      { kind: 'inspection_cancel', job_id: 'inspection' },
      'inspection_job',
    ),
  );
  await waitFor(() => expect(refresh).toHaveBeenCalled());
});

it('pauses and resumes the same job and retries terminal work by native identity', async () => {
  const { rerender } = render(<JobsPage status={status} onRefresh={refresh} />);
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'pause', job_id: job.id }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  rerender(
    <JobsPage status={{ ...status, jobs: [{ ...job, state: 'paused' }] }} onRefresh={refresh} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await waitFor(() => expect(library).toHaveBeenCalledWith({ kind: 'resume', job_id: job.id }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  rerender(
    <JobsPage status={{ ...status, jobs: [{ ...job, state: 'partial' }] }} onRefresh={refresh} />,
  );
  fireEvent.click(screen.getByRole('tab', { name: 'Past Jobs' }));
  vi.mocked(libraryData).mockResolvedValueOnce({ ...job, id: 'new-scan' });
  fireEvent.click(await screen.findByRole('button', { name: 'Retry scan' }));
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith({ kind: 'retry', job_id: job.id }, 'job'),
  );
});

it('shows empty history and supports keyboard tab focus with explicit activation', async () => {
  render(<JobsPage status={{ ...status, jobs: [] }} onRefresh={refresh} />);
  const current = screen.getByRole('tab', { name: 'Current Jobs' });
  expect(current).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('No running jobs.')).toBeVisible();
  act(() => current.focus());
  fireEvent.keyDown(current, { key: 'ArrowRight' });
  const past = screen.getByRole('tab', { name: 'Past Jobs' });
  await waitFor(() => expect(past).toHaveFocus());
  expect(current).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(past, { detail: 0 });
  expect(await screen.findByText('No past jobs.')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Past Jobs' })).toHaveAttribute('aria-selected', 'true');
  expect(library).not.toHaveBeenCalled();
});

it('chooses the requested library, excludes offline actions, blocks duplicate starts and retains native errors', async () => {
  const root = {
    id: 'first',
    label: 'First library',
    displayPath: '/generated/first',
    mode: 'referenced' as const,
    isBase: true,
    availability: 'online' as const,
    filter: defaultFilter,
    lastScan: null,
    fileCount: 1,
  };
  let rejectStart: (error: Error) => void = () => {
    throw new Error('No pending request');
  };
  vi.mocked(library).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectStart = reject;
      }),
  );
  render(
    <JobsPage
      status={{
        ...status,
        roots: [
          root,
          { ...root, id: 'offline', label: 'Offline library', availability: 'offline' },
          { ...root, id: 'second', label: 'Second library' },
        ],
      }}
      onRefresh={refresh}
    />,
  );
  const trigger = screen.getByRole('button', { name: 'Generate Thumbnails' });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const offline = await screen.findByRole('menuitem', { name: 'Offline library (offline)' });
  expect(offline).toHaveAttribute('aria-disabled', 'true');
  expect(library).not.toHaveBeenCalled();
  const menu = screen.getByRole('menu');
  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: 'First library' })).toHaveAttribute(
      'data-highlighted',
    ),
  );
  fireEvent.keyDown(menu, { key: 'End' });
  const selected = screen.getByRole('menuitem', { name: 'Second library' });
  await waitFor(() => expect(selected).toHaveAttribute('data-highlighted'));
  fireEvent.keyDown(menu, { key: 'Enter' });
  await waitFor(() =>
    expect(library).toHaveBeenCalledExactlyOnceWith({
      kind: 'generate_thumbnails',
      root_id: 'second',
    }),
  );
  expect(trigger).toBeDisabled();
  fireEvent.click(trigger);
  expect(library).toHaveBeenCalledTimes(1);
  act(() => rejectStart(new Error('Library is no longer accessible.')));
  expect(await screen.findByRole('alert')).toHaveTextContent('Library is no longer accessible.');
  expect(refresh).not.toHaveBeenCalled();
  expect(trigger).toBeEnabled();
});
