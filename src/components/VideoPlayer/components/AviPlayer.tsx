import { Box, Field, Flex, Image, Input, Text } from '@chakra-ui/react';
import { ExternalLink, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';
import type { AssetSummary, AviFrames } from '../../../bindings';
import { errorMessage, library, libraryData } from '../../../ipc';

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

// Embedded Motion JPEG images can play without converting the original. Keep
// just one small batch and one read in flight, including during rapid seeks.
export function AviPlayer({
  asset: { id, revision, name },
  poster,
  retry,
}: {
  asset: AssetSummary;
  poster: string | undefined;
  retry: () => void;
}) {
  const [batch, setBatch] = useState<AviFrames & { start: number }>();
  const [vlc, setVlc] = useState(false);
  const [problem, setProblem] = useState('');
  const [playerError, setPlayerError] = useState('');
  const [opening, setOpening] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const wanted = useRef(0);
  const image = batch?.images[frame - batch.start];
  const needFrames = !image && !problem;

  useEffect(() => {
    if (!needFrames) return;
    let active = true;
    async function load() {
      while (active) {
        const start = wanted.current;
        const result = await libraryData(
          { kind: 'avi_frames', asset_id: id, revision, start },
          'avi_playback',
        );
        if (!active) return;
        setVlc(result.vlc);
        if (!result.frames) {
          setProblem(
            result.vlc
              ? 'This AVI needs another decoder.'
              : 'This AVI can’t be played here. Only compatible Motion JPEG clips can play in the viewer.',
          );
          setPlaying(false);
          return;
        }
        if (wanted.current !== start) continue;
        setBatch({ ...result.frames, start });
        return;
      }
    }
    void load().catch((error) => {
      if (!active) return;
      setPlaying(false);
      setProblem(errorMessage(error));
    });
    return () => {
      active = false;
    };
  }, [id, revision, needFrames]);

  function seek(index: number) {
    wanted.current = index;
    setFrame(index);
  }

  useEffect(() => {
    if (!playing || !batch || needFrames) return;
    const { fps, count } = batch;
    const start = wanted.current;
    const origin = performance.now();
    let tick: number;
    function advance(now: number) {
      const index = start + Math.floor((Math.max(0, now - origin) * fps) / 1000);
      if (index >= count) {
        seek(count - 1);
        setPlaying(false);
        return;
      }
      if (index !== wanted.current) seek(index);
      tick = requestAnimationFrame(advance);
    }
    tick = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(tick);
  }, [playing, batch, needFrames]);

  async function openVlc() {
    setOpening(true);
    setPlayerError('');
    setPlaying(false);
    try {
      const result = await library({ kind: 'play_avi_in_vlc', asset_id: id, revision });
      if (result.kind !== 'done') throw new Error('Could not start VLC.');
    } catch (error) {
      setPlayerError(errorMessage(error));
    } finally {
      setOpening(false);
    }
  }

  return (
    <>
      <Flex flex="1" minH="0" align="center" justify="center" bg="black">
        {batch && !problem ? (
          <Image
            alt={name}
            src={'data:image/jpeg;base64,' + (image ?? batch.images.at(-1))}
            w="full"
            h="full"
            objectFit="contain"
            onError={() => {
              setPlaying(false);
              setProblem('This AVI contains an unreadable frame.');
            }}
          />
        ) : (
          poster && (
            <CachedPreviewImage src={poster} alt={name} w="full" h="full" objectFit="contain" />
          )
        )}
      </Flex>
      <Flex align="center" justify="center" gap="3" wrap="wrap" px="4" py="2" fontSize="sm">
        {batch && !problem ? (
          <>
            <Button
              type="button"
              onClick={() => {
                if (!playing && frame === batch.count - 1) seek(0);
                setPlaying(!playing);
              }}
            >
              <AppIcon icon={playing ? Pause : Play} size={16} />
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Field.Root flex="1" minW="6rem">
              <Field.Label srOnly>Seek video</Field.Label>
              <Input
                unstyled
                type="range"
                w="full"
                min={0}
                max={batch.count - 1}
                step={1}
                value={frame}
                aria-valuetext={clock(frame / batch.fps)}
                onChange={(event) => {
                  setPlaying(false);
                  seek(event.currentTarget.valueAsNumber);
                }}
              />
            </Field.Root>
            <Box fontVariantNumeric="tabular-nums">
              {clock(frame / batch.fps)} / {clock(batch.count / batch.fps)}
            </Box>
            {batch.hasAudio && (
              <Text color="fg.muted">Video only{vlc && ' · Use VLC for sound'}</Text>
            )}
          </>
        ) : (
          <Text role="status">{problem || 'Checking AVI playback…'}</Text>
        )}
        {vlc && (
          <Button type="button" onClick={() => void openVlc()} disabled={opening}>
            <AppIcon icon={ExternalLink} size={15} /> Play in VLC
          </Button>
        )}
        {problem && (
          <Button type="button" onClick={retry}>
            Retry playback
          </Button>
        )}
        {playerError && <Text role="alert">{playerError}</Text>}
      </Flex>
    </>
  );
}
