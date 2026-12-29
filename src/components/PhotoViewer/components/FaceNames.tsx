import { Box, chakra } from '@chakra-ui/react';
import { useLayoutEffect, useRef } from 'react';
import type { NamedFace } from '../../../bindings';
import { placeFaceNames } from '../face-name-layout';

export function FaceNames({ faces }: { faces: NamedFace[] }) {
  const layer = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const overlay = layer.current;
    if (!overlay) return;
    const labels = Array.from(overlay.children) as HTMLElement[];
    const position = () => {
      const placements = placeFaceNames(
        overlay.clientWidth,
        overlay.clientHeight,
        labels.map((label, i) => ({
          region: faces[i]!.region,
          width: label.offsetWidth,
          height: label.offsetHeight,
        })),
      );
      labels.forEach((label, i) => {
        const { left, top, above, pointer } = placements[i]!;
        label.style.left = left + 'px';
        label.style.top = top + 'px';
        label.style.setProperty('--pointer', pointer + 'px');
        label.dataset.above = String(above);
      });
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(overlay);
    labels.forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [faces]);

  return (
    <chakra.ul
      ref={layer}
      aria-label="Recognized faces"
      position="absolute"
      inset="0"
      m="0"
      p="0"
      listStyleType="none"
      overflow="clip"
      pointerEvents="none"
      userSelect="none"
    >
      {faces.map(({ name }) => (
        <chakra.li
          key={name}
          position="absolute"
          w="max-content"
          maxW="min(100%, 14rem)"
          bg="photo.controlHover"
          color="photo.controlFg"
          borderRadius="sm"
          px="2.5"
          py="1"
          fontSize="sm"
          fontWeight="medium"
          lineHeight="short"
          css={{
            _before: {
              content: '""',
              position: 'absolute',
              left: 'var(--pointer)',
              bottom: '100%',
              transform: 'translateX(-50%)',
              border: '5px solid transparent',
              borderBottomColor: 'photo.controlHover',
            },
            '&[data-above=true]::before': {
              top: '100%',
              bottom: 'auto',
              transform: 'translateX(-50%) rotate(180deg)',
            },
          }}
        >
          <Box as="bdi" display="block" truncate>
            {name}
          </Box>
        </chakra.li>
      ))}
    </chakra.ul>
  );
}
