import type { SystemStyleObject } from '@chakra-ui/react';

export const viewerBar = 'color-mix(in srgb, {colors.neutral.800} 96%, {colors.prism.violet})';
export const viewerButtons: SystemStyleObject = {
  '& button': {
    // The shared pressed-button rule uses this token in both themes.
    '--stillharbour-colors-brand-selected': '{colors.neutral.600}',
    appearance: 'none',
    display: 'inline-flex',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
    minWidth: '32px',
    height: '32px',
    borderRadius: '4px',
    color: 'inherit',
    cursor: 'pointer',
    border: 0,
    background: 'transparent',
    fontFamily: 'inherit',
    _disabled: { opacity: 0.42, cursor: 'default' },
    _focusVisible: { outline: '2px solid {colors.photo.controlFg}', outlineOffset: '-2px' },
  },
  '& button.viewer-dropdown': { bg: 'neutral.700' },
  '& button:hover:not(:disabled), & button[aria-pressed="true"], & button[data-state="open"]': {
    background: 'neutral.600',
    color: 'photo.controlFg',
  },
};
export const viewerMenu: SystemStyleObject = {
  bg: 'neutral.800',
  color: 'photo.controlFg',
  border: '1px solid {colors.neutral.600}',
  borderRadius: 'control',
  fontSize: 'sm',
  p: '1',
  boxShadow: '0 6px 22px {colors.photo.controlBg}',
  zIndex: 'popover',
  maxH: '60vh',
  overflowY: 'auto',
  '& [role=menuitem]': {
    display: 'flex',
    alignItems: 'center',
    gap: '2',
    cursor: 'pointer',
    p: '2',
    borderRadius: '4px',
    _highlighted: { bg: 'neutral.600' },
    _disabled: { color: 'neutral.300', cursor: 'default' },
  },
};
