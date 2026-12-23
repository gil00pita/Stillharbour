import { Box, Flex, Heading, chakra } from '@chakra-ui/react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';

export function JobCard({
  label,
  kind,
  title,
  running,
  timing,
  summary,
  children,
  collapsible = true,
  expanded,
  onExpandedChange,
}: {
  label: string;
  kind: string;
  title: string;
  running: boolean;
  timing?: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const shown = expanded ?? open;
  // Progress embedded in an individual workflow always exposes its controls.
  if (!collapsible) {
    return (
      <chakra.section
        className={kind === 'organization' ? 'job-entry' : 'job-row'}
        aria-label={label}
      >
        <Heading as="h3" unstyled>
          {title}
        </Heading>
        {summary}
        {children}
      </chakra.section>
    );
  }
  return (
    <chakra.section
      className="job-row"
      data-job-kind={kind}
      aria-label={label}
      bg={running ? 'accent.subtle' : 'bg.canvas'}
      border="1px solid {colors.border}"
      borderRadius="panel"
      p={{ base: '4', md: '5' }}
      mb="4"
      minW="0"
      fontSize="sm"
      lineHeight="tall"
      css={{ '& p': { margin: 0, overflowWrap: 'anywhere' } }}
    >
      <Flex align="center" gap="3" mb="2" wrap="wrap">
        <Flex align="center" columnGap="3" rowGap="1" flex="1" minW="0" wrap="wrap">
          <Heading
            as="h3"
            unstyled
            fontSize="md"
            fontWeight="semibold"
            m="0"
            overflowWrap="anywhere"
            position="relative"
            pe={running ? '1.25em' : undefined}
          >
            {running ? title.replace(/…$/, '') : title}
            {running && (
              <chakra.span
                className="job-activity"
                aria-hidden="true"
                position="absolute"
                letterSpacing="0.1em"
                _after={{ content: '"..."' }}
                _motionSafe={{ animation: 'job-dots 1.6s steps(4, jump-none) infinite' }}
              />
            )}
          </Heading>
          {timing}
        </Flex>
        <Button
          type="button"
          aria-expanded={shown}
          aria-controls={panel}
          onClick={() => (onExpandedChange ?? setOpen)(!shown)}
          color="fg.secondary"
          bg={shown ? 'brand.selected' : 'bg.panel'}
          px="2"
        >
          {shown ? 'Hide details' : 'Details'}
          <AppIcon icon={shown ? ChevronUp : ChevronDown} size={16} />
        </Button>
      </Flex>
      {summary}
      <Box id={panel} hidden={!shown} borderTop="1px solid {colors.border}" mt="4" pt="4">
        {shown && children}
      </Box>
    </chakra.section>
  );
}
