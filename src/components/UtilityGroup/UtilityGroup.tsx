import { chakra } from '@chakra-ui/react';

/** A related set of preference rows. Keep section headings outside the group. */
export const UtilityGroup = chakra('div', {
  base: {
    minWidth: 0,
    bg: 'utility.paper',
    border: '1px solid {colors.border}',
    borderRadius: 'panel',
    '& > :first-child': { borderTopRadius: 'inherit' },
    '& > :last-child': { borderBottomRadius: 'inherit' },
    '& > :not(:first-child)': { borderTop: '1px solid {colors.border}' },
  },
});
