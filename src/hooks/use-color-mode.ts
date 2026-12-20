import { useTheme } from 'next-themes';

export function useColorMode() {
  const { theme, setTheme } = useTheme();
  // The preference stays on System even while the resolved appearance changes.
  return {
    preference: theme === 'light' || theme === 'dark' ? theme : 'system',
    setColorMode: setTheme,
  };
}
