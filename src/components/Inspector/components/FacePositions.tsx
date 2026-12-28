import { Box, Circle, Image, Stack, Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import type { AssetSummary, NamedFace } from '../../../bindings';
import { errorMessage } from '../../../ipc';
import { facePreview } from '../../../library/face-preview';

export function FacePositions({ asset, faces }: { asset: AssetSummary; faces: NamedFace[] }) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    void facePreview(asset, signal).then(
      (png) => {
        if (!signal.aborted) setImage('data:image/png;base64,' + png);
      },
      (cause) => {
        if (!signal.aborted) setError(errorMessage(cause));
      },
    );
    return () => controller.abort();
  }, [asset, open]);

  return (
    <Stack gap="2" mt="4" as="section" aria-label="People in this photo">
      <Button
        alignSelf="start"
        aria-expanded={open}
        onClick={() => {
          setImage('');
          setError('');
          setOpen(!open);
        }}
      >
        {open ? 'Hide face positions' : 'Show face positions'}
      </Button>
      {open &&
        (error ? (
          <Text role="alert" color="danger.fg" fontSize="sm">
            {error}
          </Text>
        ) : image ? (
          <Box position="relative" aspectRatio="1" bg="bg.subtle" borderRadius="sm">
            <Image
              src={image}
              alt={asset.name}
              w="full"
              h="full"
              objectFit="contain"
              onError={() => setError('Could not display this photo.')}
            />
            {faces.map(({ name, region: [left, top, width, height] }, index) => (
              <Box
                key={name}
                position="absolute"
                border="2px solid"
                borderColor="white"
                outline="1px solid {colors.black}"
                borderRadius="sm"
                left={left * 100 + '%'}
                top={top * 100 + '%'}
                w={width * 100 + '%'}
                h={height * 100 + '%'}
                role="img"
                aria-label={
                  name +
                  ' at ' +
                  Math.round((left + width / 2) * 100) +
                  '% across, ' +
                  Math.round((top + height / 2) * 100) +
                  '% down'
                }
              >
                <Circle
                  position="absolute"
                  left="-1"
                  top={top > 0.1 ? '-5' : '0'}
                  size="5"
                  bg="black"
                  color="white"
                  fontSize="xs"
                  fontWeight="bold"
                >
                  {index + 1}
                </Circle>
              </Box>
            ))}
          </Box>
        ) : (
          <Text role="status" fontSize="sm">
            Loading photo…
          </Text>
        ))}
      {faces.map(({ name }, index) => (
        <Text key={name} fontSize="sm" overflowWrap="anywhere">
          {open && index + 1 + '. '}
          <bdi>{name}</bdi>
        </Text>
      ))}
    </Stack>
  );
}
