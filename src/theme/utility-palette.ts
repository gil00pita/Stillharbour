import { defineStyle } from '@chakra-ui/react';

// Portalled dialogs and panels sit outside the shell and share its local tokens.
export const utilityPalette = defineStyle({
  '--stillharbour-colors-bg': '{colors.utility.paper}',
  '--stillharbour-colors-bg-canvas': '{colors.utility.paper}',
  '--stillharbour-colors-bg-toolbar': '{colors.utility.paper}',
  '--stillharbour-colors-bg-panel': '{colors.utility.surface}',
  '--stillharbour-colors-bg-sidebar': '{colors.utility.sidebar}',
  '--stillharbour-colors-bg-input': '{colors.utility.paper}',
  '--stillharbour-colors-bg-hover': '{colors.utility.blue}',
  '--stillharbour-colors-bg-navigation': '{colors.utility.blue}',
  '--stillharbour-colors-border': '{colors.utility.line}',
  '--stillharbour-colors-fg': '{colors.utility.text}',
  '--stillharbour-colors-fg-secondary': '{colors.utility.secondary}',
  '--stillharbour-colors-fg-muted': '{colors.utility.secondary}',
  '--stillharbour-colors-brand-solid': '{colors.utility.action}',
  '--stillharbour-colors-brand-hover': '{colors.utility.hover}',
  '--stillharbour-colors-brand-contrast': '{colors.utility.onAction}',
  '--stillharbour-colors-brand-selected': '{colors.utility.blue}',
  '--stillharbour-colors-brand-focus-ring': '{colors.utility.action}',
  '--stillharbour-radii-control': '0.8rem',
  '--stillharbour-radii-panel': '1.2rem',
});
