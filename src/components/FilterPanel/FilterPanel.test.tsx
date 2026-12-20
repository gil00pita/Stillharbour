import { fireEvent, render, screen, waitFor } from '../../test/render';
import { beforeEach, expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/FilterPanel';
import { useLibraryController } from '@/hooks/use-library-controller';
import { libraryData } from '../../ipc';
import { defaultQuery } from '../../library/model';
import type { AssetQuery } from '../../bindings';
vi.mock('../../ipc', async (original) => ({
  ...(await original<typeof import('../../ipc')>()),
  libraryData: vi.fn(),
}));
const status = {
  roots: [],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
const onError = vi.fn();
const onRefresh = vi.fn(async () => {});
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
  vi.mocked(libraryData)
    .mockReset()
    .mockImplementation(async (request) => {
      if (request.kind === 'query')
        return { assets: [], total: 5, nextCursor: null, revision: '1' };
      if (request.kind === 'date_buckets') return [];
      if (request.kind === 'freeze_selection') return { id: 'token', count: 5, revision: '1' };
      throw new Error('Unexpected');
    });
});
function setup(albumScope?: AssetQuery) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  function Harness() {
    const c = useLibraryController({
      status,
      section: 'Photos',
      onError,
      onRefresh,
      initialQuery: albumScope,
      albumScope,
    });
    return (
      <FilterPanel
        controller={c}
        status={status}
        section="Photos"
        onApply={onApply}
        onClose={onClose}
        onSettings={vi.fn()}
        onRelink={vi.fn(async () => {})}
      />
    );
  }
  render(<Harness />);
  return { onApply, onClose };
}
it.each([{ albumId: 'family' }, { tag: '家族 صور 📷' }])(
  'keeps album membership fixed when resetting %o',
  async (membership) => {
    const scope = { ...defaultQuery, includeMissing: true, ...membership };
    const c = setup(scope);
    await screen.findByText(/5 matching photos/);
    expect(screen.queryByRole('button', { name: 'Album' })).not.toBeInTheDocument();
    if (scope.tag) {
      expect(screen.getByRole('textbox', { name: 'Tag' })).toHaveAttribute('readonly');
      expect(screen.getByRole('checkbox', { name: 'Include tag descendants' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Remove Tag filter' })).not.toBeInTheDocument();
    }
    fireEvent.change(screen.getByRole('textbox', { name: 'Extension' }), {
      target: { value: 'png' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(c.onApply).toHaveBeenCalledWith(expect.objectContaining(scope));
  },
);
it('blocks invalid date and byte ranges even on direct form submission', async () => {
  const c = setup();
  await screen.findByText(/5 matching photos/);
  const apply = screen.getByRole('button', { name: 'Apply filters' });
  for (const [name, value] of [
    ['Minimum bytes', '9223372036854775808'],
    ['Minimum bytes', '-1'],
    ['Minimum bytes', '2.5'],
  ] as const) {
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
    expect(apply).toBeDisabled();
    fireEvent.submit(apply.closest('form')!);
  }
  fireEvent.change(screen.getByLabelText('Minimum bytes'), {
    target: { value: '9007199254740993' },
  });
  fireEvent.change(screen.getByLabelText('Maximum bytes'), {
    target: { value: '9007199254740992' },
  });
  expect(screen.getByRole('alert')).toHaveTextContent('Maximum bytes');
  fireEvent.change(screen.getByLabelText('Maximum bytes'), {
    target: { value: '9007199254740993' },
  });
  expect(apply).toBeEnabled();
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-06-02' } });
  fireEvent.change(screen.getByLabelText('Through date'), { target: { value: '2026-06-01' } });
  expect(apply).toBeDisabled();
  expect(c.onApply).not.toHaveBeenCalled();
  expect(c.onClose).not.toHaveBeenCalled();
});
it('keeps filters as a draft until Apply without offering display settings', async () => {
  const c = setup();
  await screen.findByText(/5 matching photos/);
  fireEvent.change(screen.getByRole('textbox', { name: 'Tag' }), { target: { value: 'Family' } });
  expect(screen.queryByRole('button', { name: 'Uniform grid' })).not.toBeInTheDocument();
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  expect(c.onApply).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Select all results' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  expect(c.onApply).toHaveBeenCalledWith(expect.objectContaining({ tag: 'Family' }));
  expect(c.onClose).toHaveBeenCalledOnce();
});
it('closes on Escape without applying edits', async () => {
  const c = setup();
  await screen.findByText(/5 matching photos/);
  fireEvent.change(screen.getByRole('textbox', { name: 'Tag' }), { target: { value: 'Draft' } });
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
  expect(c.onClose).toHaveBeenCalledOnce();
  expect(c.onApply).not.toHaveBeenCalled();
});
it('resets filter draft without prematurely changing the live query', async () => {
  const c = setup();
  await screen.findByText(/5 matching photos/);
  fireEvent.change(screen.getByRole('textbox', { name: 'Tag' }), { target: { value: 'Draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('textbox', { name: 'Tag' })).toHaveValue('');
  expect(c.onApply).not.toHaveBeenCalled();
});
it('exposes explicit all-query selection and waits for native confirmation', async () => {
  const c = setup();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Select all results' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Select all results' }));
  await waitFor(() => expect(c.onClose).toHaveBeenCalledOnce());
  expect(libraryData).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'freeze_selection' }),
    'selection',
  );
});
