import { VideoPlaybackHelp } from '@/components/VideoSupport';
import { Maximize2, Minimize2 } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Box, Button, HStack, IconButton, Text, chakra } from '@chakra-ui/react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { VIDEO_PLAYBACK_POLICY, type AssetSummary, type PlaybackStatus } from '../../bindings';
import { libraryData } from '../../ipc';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';
import { AviPlayer } from './components/AviPlayer';

export function VideoPlayer({
  asset,
  poster,
  onRetry,
  fullscreen,
  pauseRef,
}: {
  pauseRef?: React.Ref<() => void>;
  fullscreen?: { active: boolean; pending: boolean; toggle: () => Promise<void> };
  asset: AssetSummary;
  poster: string | undefined;
  onRetry: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<
    'original' | 'check' | 'prepare' | 'cancel' | 'idle' | 'copy' | 'copy-failed'
  >('original');
  const [status, setStatus] = useState<PlaybackStatus>();
  const [problem, setProblem] = useState('');
  const failed = mode !== 'original' && mode !== 'copy';
  const [brokenPoster, setBrokenPoster] = useState<string>();
  const policy = mode === 'copy' ? status?.policy : VIDEO_PLAYBACK_POLICY;
  const source = `${convertFileSrc('', 'playback')}${asset.id}/${asset.revision}/${policy}`;
  const jobId = status?.jobId;

  useEffect(() => {
    if (mode !== 'check' && mode !== 'prepare' && mode !== 'cancel') return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const identity = { asset_id: asset.id, revision: asset.revision };
    async function update(action: 'check' | 'prepare' | 'cancel') {
      try {
        const result = await libraryData(
          action === 'cancel' && jobId
            ? { kind: 'cancel_playback', job_id: jobId }
            : { kind: action === 'prepare' ? 'prepare_playback' : 'playback_status', ...identity },
          'playback',
        );
        if (disposed) return;
        if (result.assetId !== asset.id || result.revision !== asset.revision) {
          setProblem('Can’t play this video. Retry playback.');
          setMode('idle');
          return;
        }
        setStatus(result);
        setProblem('');
        if (result.state === 'ready' && result.policy) setMode('copy');
        else if (result.state === 'preparing') {
          setMode('check');
          timer = setTimeout(() => void update('check'), 500);
        } else setMode('idle');
      } catch {
        if (!disposed) {
          setProblem('Can’t play this video. Try again or check Activity.');
          setMode('idle');
        }
      }
    }
    void update(mode);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [mode, asset.id, asset.revision, jobId]);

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

  function retry() {
    if (!poster || poster === brokenPoster) onRetry();
    setBrokenPoster(undefined);
    setProblem('');
    setStatus(undefined);
    setMode('original');
  }

  const avi =
    mode === 'idle' &&
    !problem &&
    status?.state === 'unsupported' &&
    (asset.detectedFormat?.toUpperCase() === 'AVI' || asset.extension.toLowerCase() === 'avi');
  useImperativeHandle(avi ? null : pauseRef, () => () => player.current?.pause(), []);
  const label = fullscreen?.active ? 'Exit full screen' : 'Full screen';
  const toggle = fullscreen && (
    <IconButton
      type="button"
      aria-label={label}
      title={label}
      aria-disabled={fullscreen.pending}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        void fullscreen.toggle();
      }}
      variant={avi ? 'ghost' : 'solid'}
      {...(!avi &&
        ({
          position: 'absolute',
          top: '3',
          right: '3',
          zIndex: 2,
          bg: 'blackAlpha.700',
          color: 'white',
          _hover: { bg: 'blackAlpha.900' },
        } as const))}
    >
      <AppIcon icon={fullscreen.active ? Minimize2 : Maximize2} />
    </IconButton>
  );
  return (
    <Box
      position="relative"
      className="video-preview"
      flex="1"
      minH="0"
      minW="0"
      display="flex"
      flexDirection="column"
    >
      {avi ? (
        <AviPlayer
          pauseRef={pauseRef ?? null}
          fullscreen={toggle}
          asset={asset}
          poster={poster}
          retry={retry}
        />
      ) : failed ? (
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
              {mode === 'copy-failed'
                ? 'The playback copy couldn’t be played.'
                : problem || status?.message || 'Can’t play this video. Checking the original…'}
            </Text>
            {mode === 'idle' && !problem && status?.state === 'unsupported' && (
              <VideoPlaybackHelp />
            )}
            {mode === 'idle' &&
              status &&
              ['can_prepare', 'failed', 'canceled'].includes(status.state) && (
                <Button type="button" onClick={() => setMode('prepare')}>
                  Prepare playback copy
                </Button>
              )}
            {(mode === 'check' || mode === 'idle') && status?.state === 'preparing' && jobId && (
              <Button type="button" variant="outline" onClick={() => setMode('cancel')}>
                Cancel preparation
              </Button>
            )}
            <Button variant="outline" type="button" onClick={retry}>
              Retry playback
            </Button>
          </HStack>
        </>
      ) : (
        <chakra.video
          ref={player}
          controls
          autoPlay
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          playsInline
          preload="metadata"
          aria-label={asset.name}
          poster={poster}
          cursor="pointer"
          onClick={(event) => {
            const video = event.currentTarget;
            if (event.defaultPrevented || event.button !== 0 || video.error) return;
            // The WebView handles clicks on its own controls. Consume the
            // picture click so the browser cannot toggle a second time.
            event.preventDefault();
            if (!video.paused) video.pause();
            else
              void video.play().catch(() => {
                // Navigation and a second click can interrupt play(). Actual
                // decode errors use the existing media error handler.
              });
          }}
          onError={() => setMode(mode === 'copy' ? 'copy-failed' : 'check')}
          w="full"
          h="full"
          minH="0"
          objectFit="contain"
          bg="black"
        />
      )}
      {!avi && toggle}
    </Box>
  );
}
