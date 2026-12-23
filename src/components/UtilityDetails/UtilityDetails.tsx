import { Box, chakra } from '@chakra-ui/react';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { AppIcon } from '@/components/AppIcon';

/** Optional reference text. Keep controls, blockers and approval conditions in the main flow. */
export function UtilityDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <chakra.details
      fontSize="sm"
      color="fg.secondary"
      css={{
        '& > summary': {
          cursor: 'pointer',
          display: 'inline-flex',
          gap: '1',
          alignItems: 'center',
          minHeight: '8',
          fontWeight: 500,
          borderRadius: 'sm',
          _hover: { color: 'fg' },
          _focusVisible: { outline: '2px solid {colors.brand.focusRing}', outlineOffset: '2px' },
          '&::-webkit-details-marker': { display: 'none' },
        },
        '&[open] > summary svg': { transform: 'rotate(90deg)' },
      }}
    >
      <summary>
        <AppIcon icon={ChevronRight} size={15} />
        {label}
      </summary>
      <Box maxW="60ch" py="2" ps="5" lineHeight="1.55" css={{ '& > p': { mt: 0, mb: '2' } }}>
        {children}
      </Box>
    </chakra.details>
  );
}
