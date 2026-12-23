import { useTheme } from 'next-themes';

export function useColorMode() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  // The preference stays on System even while the resolved appearance changes.
  return {
    preference: theme === 'light' || theme === 'dark' ? theme : 'system',
    appearance: resolvedTheme === 'dark' ? ('dark' as const) : ('light' as const),
    setColorMode: setTheme,
  };
}
