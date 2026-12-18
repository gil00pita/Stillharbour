import { Heart, SlidersHorizontal } from 'lucide-react';
import { expect, it } from 'vitest';
import { render } from '../../test/render';
import { AppIcon } from '@/components/AppIcon';

it('renders a decorative Lucide icon using the foreground colour and a fixed size', () => {
  const { container, rerender } = render(<AppIcon icon={SlidersHorizontal} />);
  const icon = container.querySelector('svg.lucide');
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  expect(icon).toHaveAttribute('width', '18');
  expect(icon).toHaveAttribute('height', '18');
  expect(icon).toHaveAttribute('stroke', 'currentColor');
  expect(icon).toHaveAttribute('fill', 'none');
  rerender(<AppIcon icon={Heart} size={14} filled />);
  const favorite = container.querySelector('svg.lucide-heart');
  expect(favorite).toHaveAttribute('width', '14');
  expect(favorite).toHaveAttribute('fill', 'currentColor');
});
