import { folderDisplayPath } from '@/utils/folder-display-path';
import { useId } from 'react';
import { Box, Icon, chakra } from '@chakra-ui/react';
import type { LibraryRoot } from '../../bindings';

export function LibraryFolder({
  empty = false,
  archive = false,
}: {
  empty?: boolean;
  archive?: boolean;
}) {
  const face = useId();
  const front = 'M2 40a5 5 0 0 1 5-6h60a5 5 0 0 1 5 6l-3 19a6 6 0 0 1-6 5H11a6 6 0 0 1-6-5Z';
  return (
    <Icon
      asChild
      aria-hidden="true"
      w="4.5rem"
      h="auto"
      flexShrink={0}
      color={empty ? 'fg.muted' : archive ? 'lavender.fg' : 'brand.solid'}
      fill="none"
    >
      <svg viewBox="0 0 76 68">
        <defs>
          <linearGradient id={face} x1="0" x2=".2" y1="0" y2="1">
            <stop stopColor="white" stopOpacity=".48" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path fill="currentColor" d="M5 22a6 6 0 0 1 6-6h15c4 0 5 5 9 5h29a6 6 0 0 1 6 6v30H5Z" />
        {!empty && (
          <g transform="rotate(10 43 25)">
            <rect x="24" y="4" width="39" height="39" rx="4" fill="currentColor" />
            <rect x="24" y="4" width="39" height="39" rx="4" fill="white" opacity=".78" />
          </g>
        )}
        {!empty && (
          <g transform="rotate(-8 37 29)">
            <rect x="14" y="8" width="43" height="38" rx="4" fill="white" />
            <rect x="18" y="12" width="35" height="28" rx="2" fill="currentColor" opacity=".15" />
            <circle cx="43" cy="19" r="3.5" fill="currentColor" opacity=".72" />
            <path
              d="m18 33 10-11a2 2 0 0 1 3 0l9 9 4-4a2 2 0 0 1 3 0l6 6v7H18Z"
              fill="currentColor"
              opacity=".6"
            />
          </g>
        )}
        <path fill="white" opacity=".9" d="M7 32h60v22H7Z" />
        <path d={front} fill="currentColor" />
        <path d={front} fill={'url(#' + face + ')'} />
        <path
          d="M7 35h60"
          stroke="white"
          strokeOpacity=".58"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </Icon>
  );
}

export function LibraryLocation({ root }: { root: LibraryRoot }) {
  return (
    <Box
      as="span"
      display="grid"
      alignContent="start"
      gap="1"
      minW={0}
      textAlign="start"
      overflowWrap="anywhere"
      css={{
        gridTemplateColumns: 'minmax(0,1fr) auto',
        columnGap: '4',
        '& > svg': { gridRow: '1 / span 3', gridColumn: 2, alignSelf: 'center' },
        '& > bdi': { gridColumn: 1 },
        '@container (max-width: 540px)': { '& > svg': { w: '3.6rem' } },
      }}
    >
      <LibraryFolder empty={root.availability !== 'online'} archive={!root.isBase} />
      <chakra.bdi fontWeight={600} fontSize="md" color="fg">
        {root.label}
      </chakra.bdi>
      <chakra.bdi color="fg.secondary" fontSize="sm">
        {folderDisplayPath(root.displayPath)}
      </chakra.bdi>
      <Box
        as="span"
        display="flex"
        alignItems="center"
        gap="2"
        flexWrap="wrap"
        mt="2"
        fontSize="sm"
        color="fg.secondary"
      >
        <Box
          as="span"
          textTransform="capitalize"
          color={root.availability === 'online' ? 'mint.fg' : 'fg'}
          fontWeight={600}
        >
          {root.availability}
        </Box>
        {Number.isFinite(root.fileCount) && (
          <Box as="span" fontVariantNumeric="tabular-nums">
            · {root.fileCount.toLocaleString()} indexed
          </Box>
        )}
      </Box>
    </Box>
  );
}
