import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../test/render';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { metadata } from '@/metadata/ipc';
import { MetadataEditor } from './components/MetadataEditor';
import type { CorrectionDetail } from '@/bindings';

vi.mock('@/metadata/ipc', () => ({ metadata: vi.fn() }));

const empty = {
  capturedAt: null,
  camera: null,
  latitude: null,
  longitude: null,
  creator: null,
  copyright: null,
};
const corrections: CorrectionDetail = {
  version: 4,
  values: empty,
  albumIds: [],
  issues: ['creator', 'capture', 'tags'],
};
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Save metadata' }));

it('saves only the entered values, zero coordinates, tags and chosen album together', async () => {
  vi.mocked(metadata)
    .mockResolvedValueOnce([
      {
        kind: 'album',
        name: 'Spring',
        id: 'spring',
        version: 7,
        archived: false,
        memberCount: 1,
        query: null,
      },
    ])
    .mockResolvedValueOnce(corrections);
  const onSaved = vi.fn();
  render(
    <MetadataEditor
      asset={{ ...fixtureAsset('one'), tags: ['Trip'] }}
      corrections={corrections}
      raw='[{"Artist":"Author","Copyright":"Existing","Make":"Canon"}]'
      onSaved={onSaved}
    />,
  );
  expect(screen.getByText(/Recorded · Author/)).toBeVisible();
  expect(screen.getByLabelText('Capture date and time')).toHaveValue('');
  expect(screen.getByLabelText('Copyright')).toHaveValue('');
  change('Capture date and time', '2020-10-05T16:09');
  change('Latitude', '0');
  submit();
  expect(screen.getByRole('alert')).toHaveTextContent('Enter both coordinates');
  expect(metadata).not.toHaveBeenCalled();
  change('Longitude', '-2.25');
  change('Creator', ' Lee ');
  change('Tags, separated by commas', 'Trip, spring');
  change('Add a person', 'Jo');
  fireEvent.click(screen.getByRole('button', { name: 'Edit albums' }));
  await screen.findByLabelText('Album assignment');
  change('Album assignment', 'spring');
  submit();
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(metadata).toHaveBeenLastCalledWith(
    {
      kind: 'save_corrections',
      asset_id: 'one',
      expected_revision: 'fixture-revision',
      expected_version: 4,
      values: {
        ...empty,
        creator: 'Lee',
        capturedAt: '2020-10-05T16:09:00',
        latitude: 0,
        longitude: -2.25,
      },
      tags: { expected: ['Trip'], tags: ['Trip', 'spring', 'Jo'] },
      album: { kind: 'membership', id: 'spring', expected_version: 7, remove: false },
    },
    'corrections',
  );
});

it('can clear catalog corrections, and keeps a stale draft open on conflict', async () => {
  const onSaved = vi.fn();
  vi.mocked(metadata).mockRejectedValueOnce(new Error('Catalog metadata changed.'));
  render(
    <MetadataEditor
      asset={fixtureAsset('one')}
      corrections={{ ...corrections, issues: ['unknown'], values: { ...empty, creator: 'Jo' } }}
      raw={null}
      onSaved={onSaved}
    />,
  );
  expect(screen.getByText(/Some fields could not be checked/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Restore recorded values' }));
  expect(screen.getByLabelText('Creator')).toHaveValue('');
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog metadata changed.');
  expect(metadata).toHaveBeenLastCalledWith(
    expect.objectContaining({ values: empty, tags: null, album: null }),
    'corrections',
  );
  expect(onSaved).not.toHaveBeenCalled();
});
