import { Box, Field, Flex, Input, Text } from '@chakra-ui/react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';
import type { AviAction } from '../../../bindings';
import { aviControl, errorMessage } from '../../../ipc';

import { PlaybackSurface } from './PlaybackSurface';
import { clock } from './clock';

function draw(reply: ArrayBuffer, canvas: HTMLCanvasElement) {
  const view = new DataView(reply);
  if (reply.byteLength < 20) throw new Error('Incomplete AVI frame.');
  const state = view.getUint32(0, true);
  const time = view.getUint32(4, true);
  const duration = view.getUint32(8, true);
  const w = view.getUint32(12, true);
  const h = view.getUint32(16, true);
  if (state > 6 || w > 960 || h > 540 || !w !== !h || reply.byteLength !== 20 + w * h * 4)
    throw new Error('Invalid AVI frame.');
  if (w) {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('The video surface is unavailable.');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(reply, 20), w, h), 0, 0);
  }
  return { state, time, duration, hasFrame: w > 0 };
}

type Props = {
  pauseRef?: React.Ref<() => void>;
  fullscreen?: React.ReactNode;
  id: string;
  revision: string;
  name: string;
  poster: string | undefined;
  retry: () => void;
};

export function EmbeddedAvi({ id, revision, name, poster, retry, fullscreen, pauseRef }: Props) {
  const screen = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(true);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const pending = useRef(new Map<'play' | 'sound' | 'time', AviAction>());

  useEffect(() => {
    if (!running) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let session: string | undefined;
    let starting = true;
    let painted = false;
    const commands = pending.current;
    async function release() {
      const target = session;
      session = undefined;
      if (target)
        await aviControl(target, { kind: 'stop' }).catch(() => {
          /* The worker also expires without polls. */
        });
    }
    async function next() {
      if (!active || !session) return;
      const before = performance.now();
      try {
        const entry = commands.entries().next().value;
        if (entry) commands.delete(entry[0]);
        const reply = await aviControl(session, entry?.[1] ?? { kind: 'poll' });
        if (!active || !screen.current) return;
        const frame = draw(reply, screen.current);
        if (frame.hasFrame && !painted) {
          painted = true;
          setVisible(true);
        }
        if (!commands.has('time')) setTime(frame.time);
        setDuration(frame.duration);
        if (frame.state === 6) {
          if (!painted) throw new Error('No video frames could be decoded.');
          setRunning(false);
          return;
        }
        const wait = frame.state === 4 ? 100 : 33;
        timer = setTimeout(
          () => void next(),
          commands.size ? 0 : Math.max(0, wait - (performance.now() - before)),
        );
      } catch (e) {
        if (active) {
          setError(errorMessage(e));
          setRunning(false);
        }
      }
    }
    async function start() {
      try {
        session = crypto.randomUUID();
        await aviControl(session, { kind: 'start', asset_id: id, revision });
        starting = false;
        if (!active) {
          await release();
          return;
        }
        await next();
      } catch (e) {
        if (active) {
          setError(errorMessage(e));
          setRunning(false);
        }
      }
    }
    void Promise.resolve().then(() => {
      if (active) return start();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      commands.clear();
      if (!starting) void release();
    };
  }, [running, id, revision]);

  function play() {
    if (!running) {
      setVisible(false);
      setTime(0);
      setPaused(false);
      setMuted(false);
      setRunning(true);
    } else {
      pending.current.set('play', { kind: paused ? 'resume' : 'pause' });
      setPaused(!paused);
    }
  }
  useImperativeHandle(
    pauseRef,
    () => () => {
      if (running && !paused) {
        pending.current.set('play', { kind: 'pause' });
        setPaused(true);
      }
    },
    [running, paused],
  );
  const playing = running && !paused;
  return (
    <>
      <Flex flex="1" minH="0" align="center" justify="center" bg="black" position="relative">
        <PlaybackSurface
          playing={playing}
          ended={!running && visible}
          disabled={!visible || !!error}
          onToggle={play}
        >
          <canvas
            ref={screen}
            aria-label={name}
            hidden={!visible}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
          {!visible && poster && (
            <CachedPreviewImage src={poster} alt={name} w="full" h="full" objectFit="contain" />
          )}
        </PlaybackSurface>
        {!running && !error && !visible && (
          <Box position="absolute">
            <Button type="button" className="primary" onClick={play}>
              <AppIcon icon={Play} />
              Play video
            </Button>
          </Box>
        )}
      </Flex>
      <Flex align="center" justify="center" gap="3" wrap="wrap" px="4" py="2" fontSize="sm">
        {error ? (
          <>
            <Text role="alert">{error}</Text>
            <Button type="button" onClick={retry}>
              Retry playback
            </Button>
          </>
        ) : running && !visible ? (
          <>
            <Text role="status">Opening video…</Text>
            <Button type="button" onClick={() => setRunning(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button type="button" onClick={play}>
              <AppIcon icon={playing ? Pause : Play} size={16} />
              {playing ? 'Pause' : visible && !running ? 'Replay' : 'Play'}
            </Button>
            <Field.Root flex="1" minW="6rem">
              <Field.Label srOnly>Seek video</Field.Label>
              <Input
                type="range"
                unstyled
                w="full"
                min={0}
                step={1}
                max={duration || 1}
                disabled={!running || !duration}
                value={Math.min(time, duration)}
                aria-valuetext={clock(time / 1000)}
                onChange={(event) => {
                  const millis = event.currentTarget.valueAsNumber;
                  pending.current.set('time', { kind: 'seek', millis });
                  setTime(millis);
                }}
              />
            </Field.Root>
            <Box fontVariantNumeric="tabular-nums">
              {clock(time / 1000)} / {duration ? clock(duration / 1000) : '–:––'}
            </Box>
            <Button
              type="button"
              disabled={!running}
              onClick={() => {
                pending.current.set('sound', { kind: 'mute', muted: !muted });
                setMuted(!muted);
              }}
            >
              <AppIcon icon={muted ? VolumeX : Volume2} size={16} />
              {muted ? 'Unmute' : 'Mute'}
            </Button>
          </>
        )}
        {fullscreen}
      </Flex>
    </>
  );
}
