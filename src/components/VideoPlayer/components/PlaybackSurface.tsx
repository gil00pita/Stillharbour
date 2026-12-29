import { chakra } from '@chakra-ui/react';
import type { ReactNode } from 'react';

// Keep controls outside the picture target. The separate transport button
// already provides a keyboard stop for the same action.
export function PlaybackSurface({
  children,
  playing,
  ended,
  disabled,
  onToggle,
}: {
  children: ReactNode;
  playing: boolean;
  ended: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <chakra.button
      type="button"
      tabIndex={-1}
      disabled={disabled}
      aria-label={playing ? 'Pause video' : ended ? 'Replay video' : 'Play video'}
      w="full"
      h="full"
      minH="0"
      display="block"
      p="0"
      bg="black"
      cursor="pointer"
      _disabled={{ cursor: 'default' }}
      onClick={onToggle}
    >
      {children}
    </chakra.button>
  );
}
