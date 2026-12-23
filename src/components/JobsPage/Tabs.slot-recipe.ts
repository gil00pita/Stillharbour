import { defineSlotRecipe } from '@chakra-ui/react';
import { focusRing } from '../../theme/focus-ring';

export const tabsRecipe = defineSlotRecipe({
  slots: ['list', 'trigger', 'content'],
  base: {
    list: { display: 'flex', width: 'full', borderBottom: '1px solid {colors.border}' },
    trigger: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: '0 0 auto',
      gap: '2',
      px: '6',
      py: '3',
      font: 'inherit',
      fontSize: 'sm',
      cursor: 'pointer',
      color: 'fg.muted',
      bg: 'transparent',
      border: 0,
      borderBottom: '2px solid transparent',
      borderRadius: 0,
      _hover: { bg: 'bg.hover' },
      _selected: { color: 'brand.solid', borderBottomColor: 'brand.solid', fontWeight: 600 },
      _focusVisible: { ...focusRing, outlineOffset: '-3px' },
    },
    content: { p: { base: '4', md: '6' } },
  },
});
