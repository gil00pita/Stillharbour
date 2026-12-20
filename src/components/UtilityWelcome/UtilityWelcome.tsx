import { Box, Heading, Text } from '@chakra-ui/react';

export function UtilityWelcome({ title, description }: { title: string; description: string }) {
  return (
    <Box
      as="section"
      aria-label="Scan introduction"
      mb="4"
      maxW="70ch"
      css={{ '& > h2': { margin: '0 0 4px' } }}
    >
      <Heading as="h2" fontSize="lg" fontWeight={500} lineHeight="title">
        {title}
      </Heading>
      <Text color="fg.muted" fontSize="sm" m="0" lineHeight="1.6">
        {description}
      </Text>
    </Box>
  );
}
