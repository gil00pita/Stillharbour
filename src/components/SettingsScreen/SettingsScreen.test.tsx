import { fireEvent, render, screen, waitFor, within } from '../../test/render';
import { expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { SettingsScreen } from '@/components/SettingsScreen';
import { ImportDestinationSettings } from '@/components/ImportDestinationSettings';
import { fixturePreferences } from '../../library/__tests__/fixtures';
import * as ipc from '../../ipc';
import type { LibraryStatus } from '../../bindings';
const status: LibraryStatus = {
  roots: [
    {
      id: 'root',
      label: 'Generated photos',
      displayPath: 'Generated root',
      mode: 'referenced',
      isBase: true,
      availability: 'offline',
      filter: fixturePreferences().scanFilter,
      lastScan: null,
      fileCount: 20,
    },
  ],
  jobs: [],
  revision: '1',
  previewGeneration: '0',
  metadataAvailable: true,
  previewAvailable: true,
};
function setup(
  onSave = vi.fn(async (value) => value),
  overrides: Partial<ComponentProps<typeof SettingsScreen>> = {},
) {
  const onRelink = vi.fn(async () => {});
  const onAddFolder = vi.fn();
  const onRescan = vi.fn(async () => {});
  const page = (updates: Partial<ComponentProps<typeof SettingsScreen>> = {}) => (
    <SettingsScreen
      preferences={fixturePreferences()}
      status={status}
      onSave={onSave}
      onRelink={onRelink}
      onAddFolder={onAddFolder}
      initialRootId={null}
      onRefresh={vi.fn()}
      onShowIssues={vi.fn()}
      onRescan={onRescan}
      onMaintenance={vi.fn(async () => {})}
      locationBusy={false}
      onError={vi.fn()}
      {...overrides}
      {...updates}
    />
  );
  const view = render(page());
  const rerender = (updates: Partial<ComponentProps<typeof SettingsScreen>>) =>
    view.rerender(page(updates));
  return { onSave, onRelink, onAddFolder, onRescan, rerender };
}
it('groups the formatter action with its folder structure heading and explanation', () => {
  const onStructure = vi.fn();
  setup(undefined, { onStructure });
  const section = within(screen.getByRole('region', { name: 'Folder structure' }));
  expect(section.getByText(/Originals stay in place/)).toBeVisible();
  fireEvent.click(section.getByRole('button', { name: 'Structure Formatter' }));
  expect(onStructure).toHaveBeenCalledOnce();
});

it('keeps one import destination and its draft through repeated catalog updates', () => {
  const roots = [{ ...status.roots[0]!, mode: 'managed' as const, availability: 'online' }];
  const save = vi.fn();
  const { rerender } = setup(undefined, {
    catalogId: 'current-catalog',
    status: { ...status, roots },
    onSaveImportDestination: save,
  });
  const destination = () => screen.getByRole('combobox', { name: 'Preferred import destination' });
  const select = destination();
  fireEvent.change(select, { target: { value: 'root' } });
  for (let revision = 2; revision <= 25; revision++) {
    rerender({ status: { ...status, roots, revision: String(revision) } });
  }
  expect(screen.getAllByRole('heading', { name: 'Import destination' })).toHaveLength(1);
  expect(screen.getAllByRole('heading', { name: 'Danger zone' })).toHaveLength(1);
  expect(destination()).toBe(select);
  expect(select).toHaveValue('root');
  expect(screen.getByRole('button', { name: 'Save import destination' })).toBeEnabled();
  expect(save).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Review reset' }));
  expect(screen.getByLabelText('Type RESET to confirm')).toBeVisible();
  rerender({ catalogId: 'other-catalog' });
  expect(screen.queryByLabelText('Type RESET to confirm')).not.toBeInTheDocument();
  expect(destination()).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Save import destination' })).toBeDisabled();
});

it('blocks a pending destination if the library becomes read-only before submission', () => {
  const onSave = vi.fn();
  const props = { catalogId: 'current-catalog', preference: null, onSave };
  const { rerender } = render(
    <ImportDestinationSettings
      {...props}
      roots={[{ ...status.roots[0]!, mode: 'managed', availability: 'online' }]}
    />,
  );
  const select = screen.getByRole('combobox', { name: 'Preferred import destination' });
  fireEvent.change(select, { target: { value: 'root' } });
  const save = screen.getByRole('button', { name: 'Save import destination' });
  expect(save).toBeEnabled();
  rerender(<ImportDestinationSettings {...props} roots={status.roots} />);
  expect(save).toBeDisabled();
  fireEvent.submit(select.closest('form')!);
  expect(onSave).not.toHaveBeenCalled();
});

it('saves and clears a catalog-scoped import hint without changing the browsing default or grants', async () => {
  const managed = {
    ...status.roots[0]!,
    id: 'destination',
    label: 'Managed copies',
    mode: 'managed' as const,
    availability: 'online',
  };
  const saveImport = vi.fn(async (rootId: string | null) => ({
    catalogId: 'current-catalog',
    rootId,
  }));
  const c = setup(undefined, {
    catalogId: 'current-catalog',
    status: { ...status, roots: [...status.roots, managed] },
    onSaveImportDestination: saveImport,
  });
  expect(screen.getByRole('option', { name: 'Generated photos — read-only' })).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox', { name: 'Preferred import destination' }), {
    target: { value: 'destination' },
  });
  expect(c.onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save import destination' }));
  await screen.findByText(
    'Import destination saved for this catalog. Folder grants and existing plans are unchanged.',
  );
  expect(screen.getByRole('combobox', { name: 'Preferred import destination' })).toHaveValue(
    'destination',
  );
  expect(saveImport).toHaveBeenLastCalledWith('destination');
  expect(c.onSave).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('combobox', { name: 'Preferred import destination' }), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save import destination' }));
  await screen.findByText(
    'Import destination saved for this catalog. Folder grants and existing plans are unchanged.',
  );
  expect(c.onSave).not.toHaveBeenCalled();
  expect(saveImport).toHaveBeenLastCalledWith(null);
  expect(c.onRescan).not.toHaveBeenCalled();
  expect(c.onRelink).not.toHaveBeenCalled();
});
it.each(['disk failure', 'foreign catalog'])(
  'retains an import choice after %s without claiming success',
  async (failure) => {
    const managed = {
      ...status.roots[0]!,
      id: 'destination',
      label: 'Managed copies',
      mode: 'managed' as const,
    };
    const saveImport = vi.fn(async () => {
      if (failure === 'disk failure') throw new Error('Catalog storage unavailable');
      return { catalogId: 'another-catalog', rootId: 'destination' };
    });
    const c = setup(undefined, {
      catalogId: 'current-catalog',
      status: { ...status, roots: [...status.roots, managed] },
      onSaveImportDestination: saveImport,
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Preferred import destination' }), {
      target: { value: 'destination' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save import destination' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      failure === 'disk failure' ? 'Catalog storage unavailable' : 'another catalog or choice',
    );
    expect(screen.getByRole('combobox', { name: 'Preferred import destination' })).toHaveValue(
      'destination',
    );
    expect(screen.getByRole('button', { name: 'Save import destination' })).toBeEnabled();
    expect(screen.queryByText(/Import destination saved for this catalog/)).not.toBeInTheDocument();
    expect(c.onSave).not.toHaveBeenCalled();
  },
);
it.each([
  ['\\\\?\\E:\\2011', 'E:\\2011'],
  ['\\\\?\\UNC\\server\\shared\\Photos', '\\\\server\\shared\\Photos'],
  ['\\\\?\\Volume{abc}\\Photos', '\\\\?\\Volume{abc}\\Photos'],
  ['C:\\Pictures\\Family', 'C:\\Pictures\\Family'],
  ['/Volumes/Photos/2011', '/Volumes/Photos/2011'],
])(
  'shows a readable location for %s in both Settings sections without changing the root',
  (path, display) => {
    const root = { ...status.roots[0]!, displayPath: path };
    const c = setup(undefined, { status: { ...status, roots: [root] } });
    expect(screen.getAllByRole('link', { name: display })).toHaveLength(2);
    expect(root.displayPath).toBe(path);
    fireEvent.click(screen.getByRole('button', { name: 'Change location for Generated photos' }));
    expect(c.onRelink).toHaveBeenCalledWith(root.id);
  },
);

it('shows scan settings inline and uses existing library IDs without saving defaults', () => {
  const c = setup();
  expect(screen.getByRole('heading', { name: 'Settings' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Change location for Generated photos' }));
  expect(c.onRelink).toHaveBeenCalledWith('root');
  expect(screen.getByRole('heading', { name: 'Scan settings' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Scan settings for Generated photos' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Library to configure' })).toHaveValue('root');
  expect(c.onRescan).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Import photo folder' }));
  expect(c.onAddFolder).toHaveBeenCalledOnce();
  expect(c.onSave).not.toHaveBeenCalled();
});
it('opens both saved paths by root ID and keeps folder errors separate from scan and relink', async () => {
  const onError = vi.fn();
  const open = vi.spyOn(ipc, 'library');
  try {
    const root = { ...status.roots[0]!, availability: 'online', displayPath: 'E:\\2011' };
    const c = setup(undefined, { status: { ...status, roots: [root] }, onError });
    const [location, scan] = screen.getAllByRole('link', { name: root.displayPath });
    let finish!: () => void;
    open.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ kind: 'done' });
      }),
    );
    fireEvent.click(location!);
    expect(location).toBeDisabled();
    fireEvent.click(location!);
    expect(open).toHaveBeenCalledExactlyOnceWith({ kind: 'open_library_folder', root_id: root.id });
    finish();
    await waitFor(() => expect(location).toBeEnabled());
    expect(onError).not.toHaveBeenCalled();
    const offline = { code: 'IO', message: 'Check the drive and folder permissions.' };
    open.mockRejectedValueOnce(offline);
    fireEvent.click(scan!);
    await waitFor(() => expect(onError).toHaveBeenCalledWith(offline));
    expect(scan).toBeEnabled();
    expect(open).toHaveBeenLastCalledWith({ kind: 'open_library_folder', root_id: root.id });
    expect(c.onRescan).not.toHaveBeenCalled();
    expect(c.onRelink).not.toHaveBeenCalled();
    expect(c.onSave).not.toHaveBeenCalled();
  } finally {
    open.mockRestore();
  }
});
it('applies the theme independently of the application defaults form', async () => {
  const { onSave } = setup();
  expect(screen.queryByRole('button', { name: /Switch to .* appearance/ })).toBeNull();
  const themes = screen.getByRole('radiogroup', { name: 'Theme' });
  expect(themes.closest('form')).toBeNull();
  const scroll = screen.getByRole('radio', { name: 'Scroll' });
  fireEvent.click(scroll);
  await waitFor(() => expect(scroll).toBeChecked());
  const dark = within(themes).getByRole('radio', { name: 'Dark' });
  fireEvent.click(dark);
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  expect(scroll).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() => expect(scroll).not.toBeChecked());
  expect(document.documentElement).toHaveClass('dark');
  expect(dark).toBeChecked();
  expect(onSave).not.toHaveBeenCalled();
  localStorage.removeItem('stillharbour-appearance');
});
it('defaults the photo wheel to Zoom and lets users discard or save Scroll', async () => {
  const { onSave } = setup();
  const zoom = screen.getByRole('radio', { name: 'Zoom' });
  const scroll = screen.getByRole('radio', { name: 'Scroll' });
  expect(zoom).toBeChecked();
  fireEvent.click(scroll);
  await waitFor(() => expect(scroll).toBeChecked());
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  await waitFor(() => expect(zoom).toBeChecked());
  fireEvent.click(scroll);
  await waitFor(() => expect(scroll).toBeChecked());
  fireEvent.click(screen.getByRole('button', { name: 'Save defaults' }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ photoWheelAction: 'scroll' })),
  );
  expect(await screen.findByText(/Defaults saved/)).toBeVisible();
});
it('keeps view choices as a draft and saves pending tags with new-folder defaults', async () => {
  const c = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Uniform grid' }));
  expect(c.onSave).not.toHaveBeenCalled();
  expect(screen.queryByRole('switch', { name: 'Read only by default' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Default library' }), {
    target: { value: 'root' },
  });
  fireEvent.click(
    within(screen.getByRole('form', { name: 'Application defaults' })).getByText('Advanced'),
  );
  fireEvent.change(defaults().getByRole('textbox', { name: 'File Extensions' }), {
    target: { value: '.PNG' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save defaults' }));
  await waitFor(() =>
    expect(c.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        galleryView: 'grid',
        rootMode: 'managed',
        defaultRootId: 'root',
        scanFilter: expect.objectContaining({ extensions: ['jpg', 'png'] }),
      }),
    ),
  );
  expect(
    await screen.findByText('Defaults saved. Existing photo folders are unchanged.'),
  ).toBeVisible();
});
it('retains unsaved values and reports a failed native save without success', async () => {
  const c = setup(
    vi.fn(async () => {
      throw new Error('Settings disk is unavailable');
    }),
  );
  fireEvent.change(screen.getByRole('combobox', { name: 'Default library' }), {
    target: { value: 'root' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save defaults' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Settings disk is unavailable');
  expect(screen.getByRole('combobox', { name: 'Default library' })).toHaveValue('root');
  expect(
    screen.queryByText('Defaults saved. Existing photo folders are unchanged.'),
  ).not.toBeInTheDocument();
  expect(c.onSave).toHaveBeenCalledOnce();
});

it.each(['5', '-1'])('discards size amount/unit/validity and pending tags (%s)', async (amount) => {
  const c = setup();
  fireEvent.click(
    within(screen.getByRole('form', { name: 'Application defaults' })).getByText('Advanced'),
  );
  fireEvent.change(defaults().getByRole('textbox', { name: 'Minimum size' }), {
    target: { value: amount },
  });
  fireEvent.change(defaults().getByRole('combobox', { name: 'Minimum size unit' }), {
    target: { value: 'GB' },
  });
  fireEvent.change(defaults().getByRole('textbox', { name: 'File Extensions' }), {
    target: { value: '.webp' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
  const advanced = within(screen.getByRole('form', { name: 'Application defaults' })).getByText(
    'Advanced',
  );
  if (!advanced.closest('details')?.open) fireEvent.click(advanced);
  expect(defaults().getByRole('textbox', { name: 'Minimum size' })).toHaveValue('');
  expect(defaults().getByRole('textbox', { name: 'Minimum size' })).toHaveAttribute(
    'aria-invalid',
    'false',
  );
  expect(defaults().getByRole('combobox', { name: 'Minimum size unit' })).toHaveValue('MB');
  expect(defaults().getByRole('textbox', { name: 'File Extensions' })).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Save defaults' }));
  await waitFor(() =>
    expect(c.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        scanFilter: expect.objectContaining({ minBytes: null, extensions: ['jpg'] }),
      }),
    ),
  );
});

function defaults() {
  return within(screen.getByRole('form', { name: 'Application defaults' }));
}

it.each([
  [null, 'Open a catalog to choose its preferred import destination'],
  ['current-catalog', 'Saving an import destination is unavailable in this session'],
])('explains unavailable import preferences for catalog %s', (catalogId, reason) => {
  setup(undefined, { catalogId });
  const destination = screen.getByRole('combobox', { name: 'Preferred import destination' });
  expect(destination).toBeDisabled();
  expect(destination).toHaveAccessibleDescription(reason);
  expect(screen.getByText(reason)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save import destination' })).toBeDisabled();
});

it('explains Windows defaults before editing and leaves library controls available', () => {
  const agent = vi
    .spyOn(navigator, 'userAgent', 'get')
    .mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
  try {
    const c = setup();
    expect(screen.getByText(/Saving application defaults is unavailable on Windows/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save defaults' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('form', { name: 'Application defaults' }));
    expect(c.onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Import photo folder' })).toBeEnabled();
  } finally {
    agent.mockRestore();
  }
});
it('explains why a paused job blocks cache cleanup', () => {
  setup(undefined, {
    status: {
      ...status,
      jobs: [
        {
          id: 'paused',
          rootId: 'root',
          state: 'paused',
          discovered: 1,
          indexed: 0,
          errors: 0,
          skipped: 0,
          startedAt: 'fixture',
          message: 'Paused',
        },
      ],
    },
  });
  expect(screen.getByRole('button', { name: 'Clear preview cache' })).toBeDisabled();
  expect(screen.getByText(/including paused jobs/)).toBeVisible();
});
it('allows a removal review during a scan while keeping relinking disabled', () => {
  setup(undefined, {
    status: { ...status, roots: [{ ...status.roots[0]!, availability: 'scanning' }] },
  });
  expect(screen.getByRole('button', { name: 'Remove library Generated photos' })).toBeEnabled();
  expect(
    screen.getByRole('button', { name: 'Remove library Generated photos' }),
  ).toHaveAccessibleDescription(/stops this library’s jobs/);
  expect(
    screen.getByRole('button', { name: 'Change location for Generated photos' }),
  ).toBeDisabled();
});

it('returns focus after cancel even when animation frames are suspended', async () => {
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  setup();
  const opener = screen.getByRole('button', { name: 'Remove library Generated photos' });
  fireEvent.click(opener);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
  fireEvent.keyDown(screen.getByRole('form', { name: 'Review library maintenance' }), {
    key: 'Escape',
  });
  await waitFor(() => expect(opener).toHaveFocus());
  vi.unstubAllGlobals();
});

it('shows active library work alongside preview actions and opens the matching issues', () => {
  const onShowIssues = vi.fn();
  setup(undefined, {
    onShowIssues,
    status: {
      ...status,
      roots: [{ ...status.roots[0]!, availability: 'online' }],
      jobs: [
        {
          id: 'thumbs',
          kind: 'thumbnails',
          rootId: 'root',
          state: 'running',
          discovered: 10,
          indexed: 2,
          skipped: 1,
          errors: 1,
          message: 'Preparing previews',
          startedAt: '2026-12-10',
        },
      ],
    },
  });
  const cache = within(screen.getByRole('region', { name: 'Preview cache' }));
  expect(cache.getByRole('button', { name: 'Clear preview cache' })).toBeDisabled();
  expect(cache.getByRole('button', { name: 'Generate Thumbnails' })).toBeVisible();
  expect(cache.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  fireEvent.click(cache.getByRole('button', { name: 'View 1 thumbnail issue in Activity' }));
  expect(onShowIssues).toHaveBeenCalledWith('thumbs');
});

it('requires the exact reset phrase, scopes it to the reviewed catalog and handles native cancellation', async () => {
  const reset = vi
    .spyOn(ipc, 'resetAppData')
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(new Error('Backup recovery required.'));
  setup(undefined, { catalogId: 'catalog-a' });
  const zone = within(screen.getByRole('region', { name: 'Danger zone' }));
  const review = () => fireEvent.click(zone.getByRole('button', { name: 'Review reset' }));
  const type = (value: string) =>
    fireEvent.change(zone.getByLabelText('Type RESET to confirm'), { target: { value } });
  const submit = () => zone.getByRole('button', { name: 'Clear all app data' });
  review();
  expect(zone.getByText(/OS credentials/)).toBeVisible();
  expect(zone.getByText(/unsaved guest uploads/)).toBeVisible();
  type('reset');
  expect(submit()).toBeDisabled();
  type('RESET');
  fireEvent.click(zone.getByRole('button', { name: 'Cancel' }));
  expect(reset).not.toHaveBeenCalled();
  review();
  expect(submit()).toBeDisabled();
  type('RESET');
  fireEvent.click(submit());
  await zone.findByRole('button', { name: 'Review reset' });
  expect(reset).toHaveBeenCalledWith('catalog-a', '1', 'RESET');
  review();
  type('RESET');
  fireEvent.click(submit());
  expect(await zone.findByRole('alert')).toHaveTextContent('Backup recovery required.');
  expect(submit()).toBeDisabled();
  reset.mockRestore();
});

it('keeps reset unavailable during a transfer and explains how to proceed', () => {
  setup(undefined, { catalogId: 'catalog-a', status: { ...status, folderSyncActive: true } });
  const zone = within(screen.getByRole('region', { name: 'Danger zone' }));
  expect(zone.getByRole('button', { name: 'Review reset' })).toBeDisabled();
  expect(zone.getByRole('status')).toHaveTextContent('Activity');
});
