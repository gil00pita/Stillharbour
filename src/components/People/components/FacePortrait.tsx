import { Box, Image, type BoxProps } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { previewUrl } from '@/library/previews';
import { facePreview } from '@/library/face-preview';
import { photoTransform } from '@/library/photoRotation';
import type { Face } from '../scan';

// Cached positions are in a centered, rotated square. Crop just the visible
// tiles using the regular preview cache, without storing another portrait.
export function FacePortrait({ face, ...props }: { face: Face } & BoxProps) {
  const { id, revision, rotation } = face;
  const key = JSON.stringify([id, revision, rotation?.version]);
  const [missing, setMissing] = useState<string>();
  const [replacement, setReplacement] = useState<{ key: string; src: string }>();
  const fallback = replacement?.key === key ? replacement.src : undefined;
  useEffect(() => {
    if (missing !== key || face.portrait) return;
    const controller = new AbortController();
    void facePreview({ id, revision, ...(rotation && { rotation }) }, controller.signal)
      .then((png) => {
        if (!controller.signal.aborted)
          setReplacement({ key, src: 'data:image/png;base64,' + png });
      })
      .catch(() => {
        /* Leave the unavailable preview blank. */
      });
    return () => controller.abort();
  }, [missing, key, id, revision, rotation, face.portrait]);
  const { left, top, width, height } = face.region;
  const side = Math.min(1, Math.max(0.01, Math.max(width, height) * 1.45));
  const start = (center: number) => Math.min(1 - side, Math.max(0, center - side / 2));
  return (
    <Box
      {...props}
      data-face-portrait=""
      position="relative"
      overflow="hidden"
      aspectRatio="1"
      bg="bg.subtle"
    >
      {face.portrait ? (
        <Image src={face.portrait} alt="" boxSize="full" objectFit="cover" />
      ) : (
        <Box
          position="absolute"
          css={{ containerType: 'size' }}
          boxSize={`${100 / side}%`}
          left={`${(-100 * start(left + width / 2)) / side}%`}
          top={`${(-100 * start(top + height / 2)) / side}%`}
        >
          <Image
            alt=""
            src={fallback || previewUrl(face, 512)}
            css={photoTransform(fallback ? 0 : (rotation?.turns ?? 0))}
            objectFit="contain"
            onError={() => setMissing(key)}
          />
        </Box>
      )}
    </Box>
  );
}
