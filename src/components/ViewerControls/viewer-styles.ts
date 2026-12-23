import type { SystemStyleObject } from '@chakra-ui/react';

export const viewerBar: SystemStyleObject = {
  bg: 'bg.sidebar',
  color: 'fg',
  '& button': {
    appearance: 'none',
    display: 'inline-flex',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    minWidth: '32px',
    height: '32px',
    borderRadius: 'control',
    color: 'inherit',
    cursor: 'pointer',
    border: 0,
    background: 'transparent',
    fontFamily: 'inherit',
    _disabled: { opacity: 0.42, cursor: 'default' },
    _focusVisible: { outline: '2px solid {colors.brand.focusRing}', outlineOffset: '-2px' },
  },
  '& button.viewer-dropdown': { bg: 'bg.navigation' },
  '& button:hover:not(:disabled), & button[data-state="open"]': {
    bg: 'bg.hover',
  },
  '& button[aria-pressed="true"]': {
    bg: 'brand.selected',
    color: 'brand.solid',
    border: '1px solid {colors.brand.solid}',
  },
};
