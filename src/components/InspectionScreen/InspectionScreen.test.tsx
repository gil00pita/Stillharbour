import { fireEvent, render, screen, waitFor, within } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import { InspectionScreen } from '@/components/InspectionScreen';
import { libraryData } from '../../ipc';
import type { InspectionJob, InspectionReport, LibraryStatus } from '../../bindings';
import { fixturePreferences } from '../../library/__tests__/fixtures';
import { storageFiles, storageSummary } from '../StorageExplorer/fixtures';
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
const status: LibraryStatus = {
  roots: [
    {
      id: 'root',
      label: 'Generated root',
      displayPath: '/generated',
      mode: 'referenced',
      availability: 'online',
      filter: fixturePreferences().scanFilter,
      lastScan: null,
      fileCount: 0,
      isBase: false,
    },
  ],
  jobs: [],
  revision: '0',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const job: InspectionJob = {
  id: 'job',
  input: { rootIds: ['root'], scope: 'all_eligible_files', task: { kind: 'storage' } },
  state: 'running',
  startedAt: '2026-11-01',
  updatedAt: '2026-11-01',
  finishedAt: null,
  filesObserved: 0,
  filesChecked: 0,
  bytesRead: '0',
  issues: 0,
  limited: false,
  message: 'Reading generated scope',
};
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'inspection_jobs') return [];
      if (request.kind === 'inspection_start') return { ...job, input: request.input };
      if (request.kind === 'inspection_job') return job;
      if (request.kind === 'inspection_cancel') return { ...job, state: 'cancel_requested' };
      throw new Error('Unexpected inspection request');
    });
});
function setup(section: 'Storage' | 'Integrity' | 'Duplicates' = 'Storage', value = status) {
  return render(
    <InspectionScreen
      section={section}
      status={value}
      navigationControl={null}
      jobsControl={null}
    />,
  );
}
it('starts a native job with selected IDs and explicit scope, then waits for native cancellation', async () => {
  setup();
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith({ kind: 'inspection_jobs' }, 'inspection_jobs'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Measure storage' }));
  await screen.findByText('Reading generated scope');
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'inspection_start',
      input: { rootIds: ['root'], scope: 'all_eligible_files', task: { kind: 'storage' } },
    },
    'inspection_job',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Cancel inspection' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Stopping…' })).toBeDisabled());
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});
it('selects libraries together without starting a scan and distinguishes indexed counts', async () => {
  const root = status.roots[0]!;
  setup('Duplicates', {
    ...status,
    roots: [
      { ...root, displayPath: '\\\\?\\E:\\2011', fileCount: 42 },
      {
        ...root,
        id: 'two',
        label: 'Travel',
        displayPath: '\\\\?\\UNC\\server\\photos\\Travel',
        fileCount: 8,
      },
    ],
  });
  const action = screen.getByRole('button', { name: 'Find duplicates' });
  await waitFor(() => expect(action).toBeEnabled());
  expect(screen.getByText('E:\\2011')).toBeVisible();
  expect(screen.getByText('\\\\server\\photos\\Travel')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: /Generated root.*42 indexed/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Travel.*8 indexed/ })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(action).toBeDisabled();
  expect(screen.getByText('0 selected')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
  expect(action).toBeEnabled();
  expect(screen.getByText('2 selected')).toBeVisible();
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'inspection_start' }),
    expect.anything(),
  );
});

it('requires a separate acknowledgement before establishing append-only baselines', async () => {
  setup('Integrity');
  fireEvent.click(screen.getByRole('radio', { name: 'Record new checksum baselines' }));
  expect(screen.getByRole('button', { name: /Establish/ })).toBeDisabled();
  const acknowledgement = screen.getByRole('checkbox', { name: /baseline/i });
  fireEvent.click(acknowledgement);
  await waitFor(() => expect(screen.getByRole('button', { name: /Establish/ })).toBeEnabled());
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'inspection_start' }),
    expect.anything(),
  );
});
it.each(['Integrity', 'Storage'] as const)(
  'shows the %s scope and explains an empty selection before scanning',
  async (section) => {
    setup(section);
    const libraries = screen.getByRole('group', { name: 'Libraries' });
    const folder = within(libraries).getByRole('checkbox', { name: /Generated root/ });
    expect(libraries).toHaveTextContent('/generated');
    expect(
      screen.getByRole('radio', {
        name: section === 'Storage' ? 'All eligible files' : 'Photos & companions',
      }),
    ).toBeChecked();
    fireEvent.click(folder);
    expect(screen.getByText('Select at least one library to continue.')).toBeVisible();
    const start = screen.getByRole('button', {
      name: section === 'Storage' ? 'Measure storage' : 'Compare checksums',
    });
    expect(start).toBeDisabled();
    fireEvent.click(folder);
    await waitFor(() => expect(start).toBeEnabled());
    expect(libraryData).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'inspection_start' }),
      expect.anything(),
    );
  },
);

it('blocks an offline root and renders native failures without fake results', async () => {
  vi.mocked(libraryData).mockRejectedValue(new Error('Catalog unavailable'));
  setup('Storage', {
    ...status,
    roots: status.roots.map((root) => ({ ...root, availability: 'offline' })),
  });
  expect(screen.getByRole('button', { name: 'Measure storage' })).toBeDisabled();
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
});

it('uses compact radio choices without starting an inspection until explicit approval', async () => {
  setup('Duplicates');
  const exact = screen.getByRole('radio', { name: 'Identical files' });
  expect(exact).toBeChecked();
  expect(screen.getByRole('radiogroup', { name: 'Match mode' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Match mode' })).not.toBeInTheDocument();
  expect(document.querySelectorAll('.duplicate-match-options img')).toHaveLength(0);
  fireEvent.click(screen.getByRole('radio', { name: 'File properties' }));
  expect(screen.getByRole('radio', { name: 'File properties' })).toBeChecked();
  expect(exact).not.toBeChecked();
  expect(await screen.findByRole('group', { name: 'Advanced candidate rules' })).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Any selected criterion' }));
  await waitFor(() =>
    expect(
      screen.getByRole('radio', { name: 'Any selected criterion' }).closest('label'),
    ).toHaveAttribute('data-state', 'checked'),
  );
  const allFiles = screen.getByRole('radio', { name: 'All eligible files' });
  fireEvent.click(allFiles);
  await waitFor(() => expect(allFiles.closest('label')).toHaveAttribute('data-state', 'checked'));
  expect(screen.getByRole('radiogroup', { name: 'Content algorithm' })).toBeVisible();
  const directBytes = screen.getByRole('radio', { name: 'Direct bytes' });
  fireEvent.click(directBytes);
  expect(libraryData).not.toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'inspection_start' }),
    expect.anything(),
  );
  await waitFor(() =>
    expect(directBytes.closest('label')).toHaveAttribute('data-state', 'checked'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Find duplicates' }));
  await screen.findByText('Reading generated scope');
  expect(libraryData).toHaveBeenCalledWith(
    {
      kind: 'inspection_start',
      input: {
        rootIds: ['root'],
        scope: 'all_eligible_files',
        task: {
          kind: 'duplicates',
          options: expect.objectContaining({
            mode: 'properties',
            algorithm: 'direct_bytes',
            rules: expect.objectContaining({ logic: 'any', filename: true }),
          }),
        },
      },
    },
    'inspection_job',
  );
  expect(exact).toBeDisabled();
  expect(allFiles).toBeDisabled();
  expect(directBytes).toBeDisabled();
  expect(exact.closest('label')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Results' })).toBeEnabled();
});

it('preserves PNG-only manual review and blocks empty property rules with card selection', async () => {
  setup('Duplicates');
  fireEvent.click(screen.getByRole('radio', { name: 'PNG8 pixels' }));
  expect(await screen.findByText(/Review matches manually/)).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Find duplicates' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('radio', { name: 'File properties' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Base filename' }));
  expect(screen.getByRole('button', { name: 'Find duplicates' })).toBeDisabled();
  expect(screen.getByText('Choose at least one property criterion.')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Logical size' }));
  expect(screen.getByRole('button', { name: 'Find duplicates' })).toBeEnabled();
});

it.each(['Duplicates', 'Integrity', 'Storage'] as const)(
  'opens %s with setup and no empty result workspace or automatic first scan',
  async (section) => {
    setup(section);
    if (section === 'Duplicates') {
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Find duplicates' })).toBeEnabled(),
      );
      expect(screen.getByRole('radiogroup', { name: 'Match mode' })).toBeVisible();
      expect(screen.queryByRole('region', { name: 'Scan introduction' })).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Find identical files or compare file properties/),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Duplicate inspection settings')).not.toBeInTheDocument();
    } else {
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /^(Compare checksums|Measure storage)$/ }),
        ).toBeEnabled(),
      );
      expect(screen.queryByRole('region', { name: 'Scan introduction' })).not.toBeInTheDocument();
      const help = screen.getByText('What gets scanned');
      expect(screen.getByText(/Library exclusions apply/)).not.toBeVisible();
      fireEvent.click(help);
      expect(screen.getByText(/Library exclusions apply/)).toBeVisible();
      fireEvent.click(help);
      expect(
        screen.queryByText(/^(Health check|Storage measurement) settings$/),
      ).not.toBeInTheDocument();
      if (section === 'Integrity') {
        const modes = within(screen.getByRole('radiogroup', { name: 'Integrity mode' }));
        expect(modes.getByRole('radio', { name: 'Compare with saved checksums' })).toBeChecked();
        const quick = modes.getByRole('radio', { name: 'Quick signature and header check' });
        fireEvent.click(quick);
        expect(quick).toBeChecked();
        expect(screen.getByRole('button', { name: 'Check headers' })).toBeEnabled();
      }
    }
    expect(screen.queryByRole('region', { name: 'Duplicate groups' })).not.toBeInTheDocument();
    expect(
      vi.mocked(libraryData).mock.calls.some(([request]) => request.kind === 'inspection_start'),
    ).toBe(false);
    expect(screen.queryByRole('button', { name: 'Scan history' })).not.toBeInTheDocument();
  },
);

it('jumps between results and visible settings without losing the match mode', async () => {
  setup('Duplicates');
  const start = screen.getByRole('button', { name: 'Find duplicates' });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(screen.getByRole('radio', { name: 'PNG8 pixels' }));
  vi.mocked(libraryData).mockImplementationOnce(async (request) => {
    if (request.kind !== 'inspection_start') throw new Error('Expected a scan');
    return { ...job, input: request.input, state: 'canceled' };
  });
  fireEvent.click(start);
  const jump = await screen.findByRole('button', { name: 'Scan settings' });
  fireEvent.click(jump);
  expect(screen.getByRole('region', { name: 'Scan settings' })).toHaveFocus();
  expect(screen.getByRole('radio', { name: 'PNG8 pixels' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Results' }));
  expect(screen.getByRole('region', { name: 'Scan results' })).toHaveFocus();
  expect(screen.getByRole('radiogroup', { name: 'Match mode' })).toBeVisible();
});

const savedReport = (id: string): InspectionReport => ({
  jobId: id,
  volumes: [],
  coverage: {
    enumerationComplete: true,
    excludedEntries: 0,
    inaccessibleEntries: 0,
    incompleteDirectories: 0,
  },
  exactOrCandidateGroups: 0,
  aliasGroups: 0,
  comparedPairs: '0',
  unknownPairs: '0',
  storage: null,
  id3Applicability: 'Not applicable',
});

it('keeps saved results visible during actual reconciliation and lets history stay selected as the scan completes', async () => {
  const saved: InspectionJob = {
    ...job,
    id: 'saved',
    state: 'completed',
    filesChecked: 7,
    updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    finishedAt: '2026-11-01',
  };
  let state: InspectionJob['state'] = 'running';
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs') return [saved];
    if (request.kind === 'inspection_start') return { ...job, id: 'refresh' };
    if (request.kind === 'inspection_job') return { ...job, id: 'refresh', state };
    if (request.kind === 'inspection_report')
      return { ...savedReport(request.job_id), storage: storageSummary };
    if (request.kind === 'inspection_findings')
      return { jobId: request.job_id, rows: [], next: null };
    throw new Error('Unexpected request');
  });
  const { container } = setup();
  const overview = await screen.findByRole('region', { name: 'Storage overview' });
  expect(await screen.findByText(/Checking for changes in the background/)).toBeVisible();
  expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
  expect(libraryData).toHaveBeenCalledWith(
    { kind: 'inspection_start', input: saved.input },
    'inspection_job',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Scan history' }));
  const versions = await screen.findByLabelText('Saved scan versions');
  fireEvent.click(within(versions).getByRole('button', { name: /Storage usage.*completed/ }));
  state = 'completed';
  await waitFor(() =>
    expect(screen.queryByText(/Checking for changes in the background/)).not.toBeInTheDocument(),
  );
  expect(screen.queryByText(/Latest scan finished/)).not.toBeInTheDocument();
  expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
  expect(container.querySelector('.inspection-content')?.firstElementChild).toContainElement(
    overview,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Scan settings' }));
  const dialog = screen.getByRole('dialog', { name: 'Storage measurement' });
  expect(within(dialog).getByText(/^Updated/)).toHaveTextContent(
    'Updated 5 min ago · completed · Historical version',
  );
  expect(libraryData).not.toHaveBeenCalledWith(
    { kind: 'inspection_report', job_id: 'refresh' },
    'inspection_report',
  );
});

it('reconciles baseline establishment as comparison only and retains offline reports without reading originals', async () => {
  const saved: InspectionJob = {
    ...job,
    state: 'completed',
    input: { ...job.input, task: { kind: 'health', mode: 'establish_baseline' } },
  };
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs') return [saved];
    if (request.kind === 'inspection_start') return { ...job, input: request.input };
    if (request.kind === 'inspection_report') return savedReport(request.job_id);
    if (request.kind === 'inspection_findings')
      return { jobId: request.job_id, rows: [], next: null };
    if (request.kind === 'inspection_job') return job;
    throw new Error('Unexpected request');
  });
  const view = setup('Integrity');
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      {
        kind: 'inspection_start',
        input: { ...saved.input, task: { kind: 'health', mode: 'compare_baseline' } },
      },
      'inspection_job',
    ),
  );
  view.unmount();
  vi.mocked(libraryData).mockClear();
  setup('Integrity', {
    ...status,
    roots: status.roots.map((root) => ({ ...root, availability: 'offline' })),
  });
  expect(await screen.findByText(/Reconnect the selected libraries/)).toBeVisible();
  expect(
    vi.mocked(libraryData).mock.calls.some(([request]) => request.kind === 'inspection_start'),
  ).toBe(false);
});

it('requires explicitly removing a previously registered missing root from the next scan scope', async () => {
  const saved: InspectionJob = {
    ...job,
    state: 'completed',
    input: { ...job.input, rootIds: ['root', 'removed-root'] },
  };
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs') return [saved];
    if (request.kind === 'inspection_report') return savedReport(request.job_id);
    if (request.kind === 'inspection_findings')
      return { jobId: request.job_id, rows: [], next: null };
    if (request.kind === 'inspection_start') return { ...job, input: request.input };
    if (request.kind === 'inspection_job') return job;
    throw new Error('Unexpected request');
  });
  setup();
  await screen.findByText(/Reconnect the selected libraries/);
  expect(
    vi.mocked(libraryData).mock.calls.some(([request]) => request.kind === 'inspection_start'),
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Scan settings' }));
  expect(screen.getByRole('button', { name: 'Measure storage' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Previously registered folder/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Measure storage' }));
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      { kind: 'inspection_start', input: job.input },
      'inspection_job',
    ),
  );
});

it('places Storage search and filters in the title bar and keeps retained controls, issues and coverage in the header dialog', async () => {
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs')
      return [{ ...job, state: 'completed', message: 'Retained generated measurement' }];
    if (request.kind === 'inspection_start' || request.kind === 'inspection_job')
      return { ...job, id: 'refresh' };
    if (request.kind === 'inspection_report')
      return {
        jobId: job.id,
        storage: storageSummary,
        volumes: [],
        coverage: {
          enumerationComplete: false,
          excludedEntries: 1,
          inaccessibleEntries: 2,
          incompleteDirectories: 3,
        },
        exactOrCandidateGroups: 0,
        aliasGroups: 0,
        comparedPairs: '0',
        unknownPairs: '0',
        id3Applicability: '',
      };
    if (request.kind === 'inspection_findings')
      return { jobId: job.id, rows: storageFiles.filter((file) => !file.assetId), next: null };
    if (request.kind === 'inspection_issues') return { jobId: job.id, rows: [], next: null };
    throw new Error('Unexpected request');
  });
  const { container } = setup();
  const search = await screen.findByRole('searchbox', { name: 'Search storage' });
  const header = container.querySelector('.app-page-header');
  expect(header).toContainElement(search);
  expect(header).toContainElement(screen.getByRole('button', { name: 'Filter' }));
  expect(container.querySelector('.inspection-content > .storage-explorer')).toBeInTheDocument();
  const content = container.querySelector('.inspection-page > .inspection-content');
  const explorer = content?.querySelector('.storage-explorer');
  expect(explorer?.parentElement).toBe(content);
  expect(explorer?.firstElementChild).toBe(
    screen.getByRole('region', { name: 'Storage overview' }),
  );
  expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
  expect(container.querySelector('.app-page-header')).not.toHaveTextContent(
    'Retained generated measurement',
  );
  expect(screen.queryByText('Storage measurement settings')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Retained inspection')).not.toBeInTheDocument();
  const inline = screen.getByRole('region', { name: 'Inspection job' });
  expect(within(inline).getByRole('button', { name: 'Cancel inspection' })).toBeEnabled();
  expect(inline.compareDocumentPosition(explorer!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText(/Inventory:/)).not.toBeInTheDocument();
  const opener = screen.getByRole('button', { name: 'Scan settings' });
  fireEvent.click(opener);
  const dialog = screen.getByRole('dialog', { name: 'Storage measurement' });
  expect(within(dialog).getByText(/^Updated/)).toHaveTextContent('completed');
  expect(within(dialog).getByText('Storage measurement settings')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Scan history' })).toBeInTheDocument();
  expect(within(dialog).getByText('Reading generated scope')).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Cancel inspection' })).toHaveLength(1);
  expect(inline).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByText('Scan details'));
  expect(within(dialog).getByText(/Inventory:/)).toHaveTextContent('3 incomplete directories');
  fireEvent.click(within(dialog).getByRole('button', { name: 'View issues' }));
  await within(dialog).findByText('No retained issues for this report.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
  fireEvent.click(opener);
  fireEvent.keyDown(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }), {
    key: 'Escape',
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
  fireEvent.click(opener);
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it('offers an explicit retry after a failed integrity run without replaying it on open', async () => {
  const failed: InspectionJob = {
    ...job,
    state: 'failed',
    message: 'Generated decoder failure',
    input: { ...job.input, task: { kind: 'health', mode: 'deep' } },
  };
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs') return [failed];
    if (request.kind === 'inspection_report') return savedReport(request.job_id);
    if (request.kind === 'inspection_findings') return { jobId: failed.id, rows: [], next: null };
    if (request.kind === 'inspection_start') return { ...job, input: request.input };
    if (request.kind === 'inspection_job') return { ...job, input: failed.input };
    throw new Error('Unexpected request');
  });
  setup('Integrity');
  const retry = await screen.findByRole('button', { name: 'Retry integrity check' });
  await waitFor(() => expect(retry).toBeEnabled());
  expect(
    vi.mocked(libraryData).mock.calls.some(([request]) => request.kind === 'inspection_start'),
  ).toBe(false);
  fireEvent.click(retry);
  await waitFor(() =>
    expect(libraryData).toHaveBeenCalledWith(
      { kind: 'inspection_start', input: failed.input },
      'inspection_job',
    ),
  );
  expect(screen.queryByRole('button', { name: 'Retry integrity check' })).not.toBeInTheDocument();
});

it('retries loading a failed saved report without starting another scan', async () => {
  let unavailable = true;
  const failed: InspectionJob = {
    ...job,
    state: 'failed',
    input: { ...job.input, task: { kind: 'health', mode: 'compare_baseline' } },
  };
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_jobs') return [failed];
    if (request.kind === 'inspection_report') {
      if (unavailable) throw new Error('Report temporarily unavailable');
      return savedReport(request.job_id);
    }
    if (request.kind === 'inspection_findings') return { jobId: failed.id, rows: [], next: null };
    throw new Error('Unexpected request');
  });
  setup('Integrity');
  expect(await screen.findByRole('alert')).toHaveTextContent('Report temporarily unavailable');
  unavailable = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading results' }));
  expect(await screen.findByText(/Showing scan from/)).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    vi.mocked(libraryData).mock.calls.some(([request]) => request.kind === 'inspection_start'),
  ).toBe(false);
});

it('requires a fresh acknowledgement when retrying failed baseline establishment', async () => {
  setup('Integrity');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Compare checksums' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Record new checksum baselines' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /baseline/i }));
  vi.mocked(libraryData).mockImplementation(async (request) => {
    if (request.kind === 'inspection_start')
      return { ...job, state: 'failed', input: request.input };
    throw new Error('Unexpected request');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Establish checksum baselines' }));
  const retry = await screen.findByRole('button', { name: 'Retry integrity check' });
  fireEvent.click(retry);
  expect(screen.getByRole('button', { name: 'Establish checksum baselines' })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /baseline/i })).not.toBeChecked();
  expect(
    vi.mocked(libraryData).mock.calls.filter(([request]) => request.kind === 'inspection_start'),
  ).toHaveLength(1);
});
