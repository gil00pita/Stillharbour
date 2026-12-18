import { Icon } from '@chakra-ui/react';
import type { LucideIcon } from 'lucide-react';

export function AppIcon({
  icon: Glyph,
  size = 18,
  filled = false,
  className,
}: {
  icon: LucideIcon;
  size?: number;
  filled?: boolean;
  className?: string | undefined;
}) {
  return (
    <Icon asChild className={className} aria-hidden="true" pointerEvents="none">
      <Glyph
        size={size}
        strokeWidth={size >= 32 ? 1.5 : 2}
        fill={filled ? 'currentColor' : 'none'}
      />
    </Icon>
  );
}
