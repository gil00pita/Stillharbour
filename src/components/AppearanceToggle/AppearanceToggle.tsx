import { Moon, Sun } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { IconButton } from '@chakra-ui/react';
import { useColorMode } from '../../hooks/use-color-mode';

export function AppearanceToggle() {
  const { colorMode, toggleColorMode } = useColorMode();
  const label = colorMode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance';
  return (
    <IconButton aria-label={label} title={label} onClick={toggleColorMode} variant="outline">
      <AppIcon icon={colorMode === 'dark' ? Sun : Moon} />
    </IconButton>
  );
}
