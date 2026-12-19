import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../test/render';
import { FilterSidebar } from '@/components/FilterSidebar';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

it('respects Escape consumed by a child', () => {
  const close = vi.fn();
  render(
    <FilterSidebar id="filters" onApply={vi.fn()} onReset={vi.fn()} onClose={close}>
      <button onKeyDown={(event) => event.preventDefault()}>Nested control</button>
    </FilterSidebar>,
  );
  fireEvent.keyDown(screen.getByRole('button', { name: 'Nested control' }), { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
});

it('prevents busy dismissal and stops Escape reaching a parent dialog', () => {
  const close = vi.fn();
  const parentKeyDown = vi.fn();
  render(
    <div onKeyDown={parentKeyDown}>
      <FilterSidebar id="filters" onApply={vi.fn()} onReset={vi.fn()} onClose={close} busy>
        <button>Nested control</button>
      </FilterSidebar>
    </div>,
  );
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(close).not.toHaveBeenCalled();
  expect(parentKeyDown).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toHaveAttribute('open');
});
