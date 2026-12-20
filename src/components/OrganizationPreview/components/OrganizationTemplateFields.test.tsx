import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../../test/render';
import { OrganizationTemplateFields } from './OrganizationTemplateFields';

it('shows the saved custom folder as preview only and allows switching to Undated', async () => {
  const onChange = vi.fn();
  render(
    <OrganizationTemplateFields
      template={{
        pattern: '{capture:%Y}/{original_stem}.{ext}',
        event: '',
        missingDate: { custom: 'To sort' },
      }}
      busy={false}
      onChange={onChange}
    />,
  );
  expect(screen.getByRole('radio', { name: 'Custom folder (preview only)' })).toBeChecked();
  expect(screen.getByText('To sort')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Use Undated folder' }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith({ missingDate: 'undated' }));
});

it('retains a legacy saved event rule until the user chooses a date-based preset', async () => {
  const onChange = vi.fn();
  const pattern = '{event}/{capture:%Y-%m-%d}/{original_stem}.{ext}';
  render(
    <OrganizationTemplateFields
      template={{ pattern, event: 'Retained trip', missingDate: 'undated' }}
      busy={false}
      onChange={onChange}
    />,
  );
  expect(screen.getByRole('textbox', { name: 'Event name' })).toHaveValue('Retained trip');
  expect(screen.getByRole('textbox', { name: 'Path template' })).toHaveValue(pattern);
  expect(screen.getByRole('combobox', { name: 'Folder levels' })).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'By date' }));
  await screen.findByRole('radio', { name: 'Date & time' });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: 'Date & time' }));
  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith({
      pattern: '{capture:%Y-%m-%d}/{capture:%H%M%S}_{original_stem}.{ext}',
      event: '',
    }),
  );
});
