import { utilityPalette } from '../../theme/utility-palette';
import { defineStyle } from '@chakra-ui/react';

// Scope the shared button, field and navigation recipes to the active workspace.
export const utilityWorkspace = defineStyle({
  ...utilityPalette,
  bg: 'utility.paper',
  color: 'utility.text',
  '& .sidebar nav[aria-label] button[aria-current=page]': { color: 'utility.action' },
  '& .workspace-page button.primary': { borderRadius: '2rem', px: '5' },
  '& .workspace-page input:is([type=radio],[type=checkbox])': { accentColor: 'utility.action' },
  '& .workspace-page :is(h1,h2,h3)': { letterSpacing: '-0.02em' },
  '& .app-page-header button[aria-current=location]': { color: 'utility.action' },
  '& .app-page-header button[aria-current=location]::after': { bg: 'utility.action' },
  '& .workspace-page .segmented-control label': { border: '1px solid transparent' },
  '& .workspace-page .segmented-control label[data-state=checked]': {
    color: 'utility.action',
    borderColor: 'utility.action',
  },
  '& .scan-heading button': { color: 'utility.action' },
  '& .workspace-page :is(.structure-review-summary, .inspection-job) strong': {
    color: 'utility.action',
  },
  '@media (max-width: 760px)': {
    '& .workspace-page button.primary': { px: '3' },
  },
});
