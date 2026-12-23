import { Box } from '@chakra-ui/react';
import { useEffect, useState, type RefObject } from 'react';
import { Button } from '@/components/Button';
import { focusUtilitySection } from '@/utils/focus-utility-section';

type Target = RefObject<HTMLElement | null>;

export function UtilityNavigation({ settings, results }: { settings: Target; results: Target }) {
  const [inResults, setInResults] = useState(false);
  useEffect(() => {
    const report = results.current;
    const pane = report?.parentElement;
    if (!report || !pane) return;
    const update = () => {
      const offset = report.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      setInResults(pane.scrollTop > 0 && offset < pane.clientHeight / 3);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    observer.observe(report);
    if (settings.current) observer.observe(settings.current);
    pane.addEventListener('scroll', update, { passive: true });
    return () => {
      pane.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [settings, results]);

  return (
    <Box
      role="group"
      aria-label="Jump to section"
      display="flex"
      alignItems="center"
      gap="1"
      css={{
        '& button': {
          bg: 'transparent',
          color: 'fg.secondary',
          position: 'relative',
          _hover: { bg: 'bg.hover' },
        },
        '& button[aria-current]': {
          color: 'brand.solid',
          fontWeight: 600,
          _after: {
            content: '""',
            position: 'absolute',
            bottom: '-1px',
            insetInline: '3',
            height: '2px',
            borderRadius: 'control',
            bg: 'brand.solid',
          },
        },
        '@media (max-width:760px)': { '& button': { px: '2' } },
      }}
    >
      <Button
        type="button"
        aria-current={!inResults ? 'location' : undefined}
        onClick={() => focusUtilitySection(settings.current)}
      >
        Scan settings
      </Button>
      <Button
        type="button"
        aria-current={inResults ? 'location' : undefined}
        onClick={() => focusUtilitySection(results.current)}
      >
        Results
      </Button>
    </Box>
  );
}
