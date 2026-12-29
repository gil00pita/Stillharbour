import { fixtureAsset, fixturePreferences } from './__tests__/fixtures';
import { fireEvent, render, screen, waitFor } from '../test/render';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { libraryData } from '../ipc';
import { useViewerDetail } from '@/hooks/use-viewer-detail';
import { Inspector } from '@/components/Inspector';
import { LibraryScreen } from '@/components/LibraryScreen';
vi.mock('../ipc', async (original) => ({
  ...(await original<typeof import('../ipc')>()),
  libraryData: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(libraryData).mockReset();
});
describe('native read failure states', () => {
  it('shows query failure without claiming an empty or current result set and retries', async () => {
    vi.mocked(libraryData)
      .mockRejectedValueOnce(new Error('Catalog is busy.'))
      .mockResolvedValueOnce([]);
    const onError = vi.fn();
    render(
      <LibraryScreen
        onShowIssues={vi.fn()}
        defaults={fixturePreferences()}
        status={{
          roots: [],
          jobs: [],
          revision: '1',
          previewGeneration: '0',
          metadataAvailable: true,
          previewAvailable: true,
        }}
        section="Photos"
        onError={onError}
        onRefresh={vi.fn()}
        onSettings={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole('heading', { name: 'Library couldn’t be loaded' }),
    ).toBeVisible();
    expect(screen.queryByText('No matching photos yet')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Photos' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument();
    vi.mocked(libraryData).mockResolvedValueOnce({
      assets: [],
      total: 0,
      nextCursor: null,
      revision: '1',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry library' }));
    expect(await screen.findByText('No matching photos yet')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Photos (0)' })).toBeVisible();
    expect(onError).toHaveBeenCalled();
  });
  it('gives Inspector a failed state, retry and initial keyboard focus', async () => {
    vi.mocked(libraryData).mockRejectedValue(new Error('Photo is unavailable.'));
    function Review() {
      const details = useViewerDetail(fixtureAsset('generated'), '1', true, vi.fn());
      return (
        <Inspector
          reviewing={false}
          onScrollPosition={vi.fn()}
          scrollPosition={{ current: 0 }}
          onSaved={vi.fn()}
          id="generated"
          details={details}
          onClose={vi.fn()}
          onAnnotate={vi.fn()}
        />
      );
    }
    render(<Review />);
    expect(await screen.findByText('Photo details couldn’t be loaded.')).toBeVisible();
    expect(screen.queryByText('Loading details…')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Photo details' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Retry details' }));
    await waitFor(() => expect(libraryData).toHaveBeenCalledTimes(2));
  });
});
