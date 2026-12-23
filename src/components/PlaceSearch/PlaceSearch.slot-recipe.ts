import { defineSlotRecipe } from '@chakra-ui/react';

export const placeSearchRecipe = defineSlotRecipe({
  slots: ['positioner', 'content', 'body', 'title'],
  base: {
    positioner: { zIndex: 'popover' },
    content: {
      _closed: { display: 'none' },
      bg: 'bg.panel',
      color: 'fg',
      fontSize: 'sm',
      border: '1px solid {colors.border.control}',
      borderRadius: 'panel',
    },
    body: { p: '4' },
    title: { fontSize: 'sm', fontWeight: '600' },
  },
});
