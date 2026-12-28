import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../test/render';
import { fixtureAsset } from '../../library/__tests__/fixtures';
import { facePreview } from '../../library/face-preview';
import { FacePositions } from './components/FacePositions';

vi.mock('../../library/face-preview', () => ({ facePreview: vi.fn() }));

it('shows each saved name against its box on a checked preview, only on request', async () => {
  vi.mocked(facePreview)
    .mockResolvedValueOnce('cG5n')
    .mockRejectedValueOnce(new Error('Preview unavailable.'));
  render(
    <FacePositions
      asset={fixtureAsset('a')}
      faces={[
        { name: 'Lee', region: [0.65, 0.2, 0.2, 0.3] },
        { name: 'Sam', region: [0.15, 0.1, 0.2, 0.4] },
      ]}
    />,
  );
  expect(facePreview).not.toHaveBeenCalled();
  expect(screen.getByText('Sam')).toBeVisible();
  const show = () => fireEvent.click(screen.getByRole('button', { name: 'Show face positions' }));
  show();
  expect(await screen.findByRole('img', { name: 'Lee at 75% across, 35% down' })).toHaveTextContent(
    '1',
  );
  expect(screen.getByRole('img', { name: 'Sam at 25% across, 30% down' })).toHaveTextContent('2');
  fireEvent.click(screen.getByRole('button', { name: 'Hide face positions' }));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Preview unavailable.');
  expect(screen.queryByRole('img')).toBeNull();
});
