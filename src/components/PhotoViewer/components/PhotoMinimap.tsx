import { Box, IconButton } from '@chakra-ui/react';
import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { centerPhoto, loadedPhoto } from '@/library/viewerMotion';

export function PhotoMinimap({
  canvas,
  turns,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  turns: number;
}) {
  const minimap = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const grip = useRef({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const viewport = canvas.current;
    const button = minimap.current;
    const thumbnail = preview.current;
    const marker = indicator.current;
    const context = thumbnail?.getContext('2d');
    if (!viewport || !button || !thumbnail || !marker || !context) return;

    const track = () => {
      const { scrollWidth, scrollHeight, scrollLeft, scrollTop, clientWidth, clientHeight } =
        viewport;
      if (!scrollWidth || !scrollHeight) return;
      marker.style.left = `${(100 * scrollLeft) / scrollWidth}%`;
      marker.style.top = `${(100 * scrollTop) / scrollHeight}%`;
      marker.style.width = `${(100 * clientWidth) / scrollWidth}%`;
      marker.style.height = `${(100 * clientHeight) / scrollHeight}%`;
    };
    const resize = () => {
      if (!thumbnail.width) return;
      const scale = Math.min(
        0.5,
        (viewport.clientWidth * 0.25) / thumbnail.width,
        (viewport.clientHeight * 0.28) / thumbnail.height,
      );
      button.style.width = `${thumbnail.width * scale}px`;
      button.style.height = `${thumbnail.height * scale}px`;
      button.dataset.compact = String(viewport.clientHeight < 300);
      button.style.display = 'block';
      track();
    };
    const observer = new ResizeObserver(resize);
    const draw = () => {
      const image = loadedPhoto(viewport);
      if (!image) return;
      const scale = 320 / Math.max(image.naturalWidth, image.naturalHeight);
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const sideways = turns % 2 !== 0;
      thumbnail.width = sideways ? height : width;
      thumbnail.height = sideways ? width : height;
      context.translate(thumbnail.width / 2, thumbnail.height / 2);
      context.rotate((turns * Math.PI) / 2);
      context.drawImage(image, -width / 2, -height / 2, width, height);
      observer.observe(image);
      resize();
    };
    draw();
    observer.observe(viewport);
    viewport.addEventListener('load', draw, true);
    viewport.addEventListener('scroll', track);
    return () => {
      observer.disconnect();
      viewport.removeEventListener('load', draw, true);
      viewport.removeEventListener('scroll', track);
    };
  }, [canvas, turns]);

  function pan(event: PointerEvent<HTMLButtonElement>) {
    const viewport = canvas.current;
    if (!viewport) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    viewport.scrollTo(
      ((event.clientX - bounds.left - grip.current.left) / bounds.width) * viewport.scrollWidth,
      ((event.clientY - bounds.top - grip.current.top) / bounds.height) * viewport.scrollHeight,
    );
  }

  return (
    <IconButton
      unstyled
      type="button"
      ref={minimap}
      className="viewer-minimap"
      aria-label="Photo minimap"
      title="Click, drag or use the arrow keys to pan. Press Enter to centre."
      position="absolute"
      right="5"
      bottom="5"
      border="0"
      p="0"
      display="none"
      css={{
        '&[data-compact=true]': { right: 'calc({sizes.control} + {spacing.8})' },
        '& canvas': { display: 'block', width: '100%', height: '100%' },
      }}
      overflow="hidden"
      borderRadius="control"
      bg="photo.controlBg"
      outline="1px solid {colors.photo.controlFg}"
      cursor="grab"
      touchAction="none"
      _active={{ cursor: 'grabbing' }}
      onPointerDown={(event) => {
        const bounds = indicator.current?.getBoundingClientRect();
        if (!bounds || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        grip.current =
          event.target === indicator.current
            ? { left: event.clientX - bounds.left, top: event.clientY - bounds.top }
            : { left: bounds.width / 2, top: bounds.height / 2 };
        pan(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) pan(event);
      }}
      onKeyDown={(event) => {
        const viewport = canvas.current;
        if (!viewport || !event.key.startsWith('Arrow')) return;
        event.preventDefault();
        event.stopPropagation();
        const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
          viewport.scrollBy((direction * viewport.clientWidth) / 4, 0);
        else viewport.scrollBy(0, (direction * viewport.clientHeight) / 4);
      }}
      onClick={(event) => {
        const viewport = canvas.current;
        if (viewport && event.detail === 0) centerPhoto(viewport);
      }}
    >
      <canvas ref={preview} width={0} height={0} aria-hidden="true" />
      <Box
        as="span"
        ref={indicator}
        position="absolute"
        border="2px solid {colors.photo.controlFg}"
        outline="12rem solid {colors.photo.controlBg}"
        _before={{
          content: '""',
          position: 'absolute',
          inset: 0,
          border: '1px solid {colors.photo.controlInk}',
        }}
      />
    </IconButton>
  );
}
