import { Box, Heading, Text, chakra } from '@chakra-ui/react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useColorMode } from '../../../hooks/use-color-mode';

const themes = [
  { value: 'system', label: 'System', icon: <AppIcon icon={Monitor} /> },
  { value: 'light', label: 'Light', icon: <AppIcon icon={Sun} /> },
  { value: 'dark', label: 'Dark', icon: <AppIcon icon={Moon} /> },
] as const;

export function ThemeSettings() {
  const { preference, setColorMode } = useColorMode();
  return (
    <chakra.section
      className="settings-section"
      aria-labelledby="theme-title"
      display="flex"
      flexWrap="wrap"
      alignItems="center"
      gap="4"
      py="8"
      borderBottom="1px solid {colors.border}"
    >
      <Box flex="1 1 16rem">
        <Heading
          as="h2"
          unstyled
          id="theme-title"
          fontSize="md"
          fontWeight="600"
          letterSpacing="-0.01em"
        >
          Theme
        </Heading>
        <Text mt="2" fontSize="sm" lineHeight="control" color="fg.muted">
          System follows your computer’s appearance.
        </Text>
      </Box>
      <Box flex="0 1 20rem" minW="0">
        <SegmentedControl
          labelledBy="theme-title"
          value={preference}
          choices={themes}
          disabled={false}
          onChange={setColorMode}
        />
      </Box>
    </chakra.section>
  );
}
