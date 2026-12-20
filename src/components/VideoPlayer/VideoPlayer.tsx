import { Box, Button, HStack, Text, chakra } from '@chakra-ui/react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useLayoutEffect, useRef, useState } from 'react';
import { VIDEO_PLAYBACK_POLICY, type AssetSummary } from '../../bindings';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';

export function VideoPlayer({
  asset,
  poster,
  onRetry,
}: {
  asset: AssetSummary;
  poster: string | undefined;
  onRetry: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [brokenPoster, setBrokenPoster] = useState<string>();
  const source = `${convertFileSrc('', 'playback')}${asset.id}/${asset.revision}/${VIDEO_PLAYBACK_POLICY}`;

  useLayoutEffect(() => {
    const video = player.current;
    if (!video) return;
    video.src = source;
    return () => {
      // Release the stream immediately, including audio on navigation or close.
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [source, failed]);

  return (
    <Box className="video-preview" flex="1" minH="0" minW="0" display="flex" flexDirection="column">
      {failed ? (
        <>
          <Box flex="1" minH="0">
            {poster && poster !== brokenPoster && (
              <CachedPreviewImage
                src={poster}
                alt={asset.name}
                w="full"
                h="full"
                objectFit="contain"
                onError={() => setBrokenPoster(poster)}
              />
            )}
          </Box>
          <HStack justify="center" px="4" py="2" gap="3" wrap="wrap" textAlign="center">
            <Text role="status" fontSize="sm">
              Can’t play this video. The file may be offline or its format unsupported.
            </Text>
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                if (!poster || poster === brokenPoster) onRetry();
                setBrokenPoster(undefined);
                setFailed(false);
              }}
            >
              Retry playback
            </Button>
          </HStack>
        </>
      ) : (
        <chakra.video
          ref={player}
          controls
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          playsInline
          preload="metadata"
          aria-label={asset.name}
          poster={poster}
          onError={() => setFailed(true)}
          w="full"
          h="full"
          minH="0"
          objectFit="contain"
          bg="black"
        />
      )}
    </Box>
  );
}
