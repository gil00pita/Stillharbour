import { Box, defineStyle, type BoxProps } from '@chakra-ui/react';

/** Keep each file and its evidence together when the column headers no longer fit. */
const tableLayout = defineStyle({
  containerType: 'inline-size',
  containerName: 'utility-report',
  minWidth: 0,
  '& table': { fontVariantNumeric: 'tabular-nums' },
  '& thead th': { color: 'fg.secondary', fontWeight: 500 },
  '& tbody tr:hover': { bg: 'bg.panel' },
  '& .compact-column': { display: 'none' },
  '@container utility-report (max-width: 748px)': {
    '&& table': { display: 'block', width: 'full', minWidth: 0, tableLayout: 'auto' },
    '&& thead': { srOnly: true },
    '&& caption:not([data-hidden])': { display: 'block' },
    '&& tbody': { display: 'block' },
    '&& tbody tr': {
      display: 'grid',
      gridTemplateColumns: 'minmax(0,1fr)',
      gap: '1.5',
      borderTop: '1px solid {colors.border}',
      py: '4',
      px: '2',
    },
    '&& tbody tr > :is(th,td)': {
      position: 'relative',
      minWidth: 0,
      maxWidth: 'none',
      overflowWrap: 'anywhere',
      p: 0,
      border: 0,
      '&:first-child': { fontWeight: 600, pb: '2' },
      '&:not(:first-child)': { paddingInlineStart: 'min(40%, 13rem)' },
      '& > p': { m: 0, mt: '1', color: 'fg.secondary' },
      '& small': { maxWidth: 'none' },
    },
    '&& tbody tr > td > .compact-column': {
      display: 'block',
      position: 'absolute',
      insetInlineStart: 0,
      top: 0,
      width: 'min(36%, 12rem)',
      color: 'fg.secondary',
      fontWeight: 400,
    },
    '&& tbody tr > td button': { maxWidth: 'full', whiteSpace: 'normal', overflowWrap: 'anywhere' },
  },
});

export function UtilityTable({ css, ...props }: BoxProps) {
  return <Box {...props} css={[css, tableLayout]} />;
}

export function CompactColumn({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="compact-column">
      {children}
    </span>
  );
}
