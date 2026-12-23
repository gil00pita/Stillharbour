import { defineSlotRecipe, defineStyle } from '@chakra-ui/react';
import { focusRing } from '../../theme/focus-ring';

const choice = defineStyle({
  display: 'flex',
  alignItems: 'center',
  gap: '2',
  cursor: 'pointer',
  p: '2',
  borderRadius: 'control',
  _highlighted: { bg: 'brand.selected', color: 'brand.solid' },
  _disabled: { color: 'fg.muted', opacity: 0.65, cursor: 'default' },
});

// Viewer, photo context and job menus all mount outside the app shell.
export const menuRecipe = defineSlotRecipe({
  slots: ['positioner', 'content', 'item', 'triggerItem', 'separator'],
  base: {
    positioner: { zIndex: 'popover' },
    content: {
      bg: 'bg.elevated',
      color: 'fg',
      border: '1px solid {colors.border.control}',
      borderRadius: 'panel',
      fontSize: 'sm',
      p: '1',
      _focusVisible: { ...focusRing, outlineOffset: '-2px' },
      maxH: '60vh',
      overflowY: 'auto',
    },
    item: choice,
    triggerItem: choice,
    separator: { border: 0, borderTop: '1px solid {colors.border}', my: '1' },
  },
});
