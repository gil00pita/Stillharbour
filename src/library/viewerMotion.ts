import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { AssetSummary } from '../bindings';

export type PhotoOrigin = { rect: DOMRect; src: string };
export function photoOrigin(opener: HTMLElement | null): PhotoOrigin | undefined {
  if (!opener?.isConnected) return;
  const images = [...opener.querySelectorAll<HTMLImageElement>('img')].filter(
    (image) => image.complete && image.naturalWidth > 0 && getComputedStyle(image).opacity !== '0',
  );
  const image = images.sort((a, b) => b.naturalWidth - a.naturalWidth)[0];
  if (!image) return;
  const rect = image.getBoundingClientRect();
  const viewport = opener.closest('.asset-viewport')?.getBoundingClientRect();
  if (viewport && (rect.bottom <= viewport.top || rect.top >= viewport.bottom)) return;
  if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight) return;
  // Contained images can have letterboxing inside a tile's image element.
  if (getComputedStyle(image).objectFit === 'contain') {
    const sideways = Number(image.closest<HTMLElement>('[data-turns]')?.dataset.turns ?? 0) % 2;
    const sourceWidth = sideways ? image.naturalHeight : image.naturalWidth;
    const sourceHeight = sideways ? image.naturalWidth : image.naturalHeight;
    const scale = Math.min(rect.width / sourceWidth, rect.height / sourceHeight);
    const width = sourceWidth * scale;
    const height = sourceHeight * scale;
    return {
      src: image.currentSrc || image.src,
      rect: new DOMRect(
        rect.x + (rect.width - width) / 2,
        rect.y + (rect.height - height) / 2,
        width,
        height,
      ),
    };
  }
  return { src: image.currentSrc || image.src, rect };
}
function tileOrigin(id: string) {
  const tile = [...document.querySelectorAll<HTMLElement>('[data-asset-id]')].find(
    (element) => element.dataset.assetId === id,
  );
  return photoOrigin(tile ?? null);
}
function reducedMotion() {
  return (
    document.visibilityState === 'hidden' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}
function motion(
  frame: HTMLElement,
  rect: DOMRect | undefined,
  opening: boolean,
  current?: Keyframe,
) {
  if (!frame.animate || reducedMotion()) return null;
  const box = frame.getBoundingClientRect();
  const transform =
    rect && box.width && box.height
      ? `translate(${rect.left - box.left}px, ${rect.top - box.top}px) scale(${rect.width / box.width}, ${rect.height / box.height})`
      : 'scale(0.96)';
  const styles = getComputedStyle(frame);
  const duration =
    parseFloat(styles.getPropertyValue(opening ? '--viewer-open-ms' : '--viewer-close-ms')) ||
    (opening ? 250 : 150);
  const start = { transform, opacity: rect ? 1 : 0 };
  const end = { transform: 'none', opacity: 1 };
  return frame.animate(opening ? [start, end] : [current ?? end, start], {
    duration,
    easing: styles.getPropertyValue('--viewer-ease').trim() || 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'both',
  });
}

export function centerPhoto(viewport: HTMLElement) {
  viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
  viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
}

export function loadedPhoto(viewport: HTMLElement) {
  return [...viewport.querySelectorAll('img')]
    .reverse()
    .find((image) => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0);
}

const pixelsAtMaximum = 8;
const stepsPerDoubling = 3;

function zoomSteps(limit: number) {
  return Math.max(1, Math.round(Math.log2(limit) * stepsPerDoubling));
}

export function usePhotoZoom(key: string) {
  const [state, setState] = useState({ key, step: 0, limit: 1.25, fit: 1, preset: 0 });
  const measure = useCallback(
    (fit: number, resized: boolean) => {
      const limit = Math.max(1.25, pixelsAtMaximum / fit);
      setState((previous) => {
        if (previous.key === key && previous.fit === fit && previous.limit === limit)
          return previous;
        const step = previous.key === key ? previous.step : 0;
        const atMaximum = resized && step === zoomSteps(previous.limit);
        const maxStep = zoomSteps(limit);
        return { key, limit, fit, preset: 0, step: atMaximum ? maxStep : Math.min(step, maxStep) };
      });
    },
    [key],
  );
  const step = state.key === key ? state.step : 0;
  const maxStep = zoomSteps(state.limit);
  const scale =
    state.key === key && state.preset
      ? state.preset / state.fit
      : step === maxStep
        ? state.limit
        : 2 ** (step / stepsPerDoubling);
  const percent = Math.round(scale * state.fit * 100);
  const presets = [10, 25, 50, 75, 100, 150, 200, 300, 400, 600, 800].filter(
    (value) =>
      value > Math.round(state.fit * 100) && value <= Math.round(state.limit * state.fit * 100),
  );
  function setPercent(value: number) {
    if (!presets.includes(value)) return;
    const preset = value / 100;
    const step = Math.min(
      maxStep,
      Math.max(1, Math.round(Math.log2(preset / state.fit) * stepsPerDoubling)),
    );
    setState({ ...state, key, step, preset });
  }
  const setStep = useCallback(
    (value: number | ((step: number) => number)) => {
      setState((current) => {
        const next = typeof value === 'function' ? value(current.step) : value;
        const step = Math.max(0, Math.min(next, zoomSteps(current.limit)));
        return current.key === key && current.step === step && !current.preset
          ? current
          : { ...current, key, step, preset: 0 };
      });
    },
    [key],
  );
  return { step, maxStep, scale, measure, setStep, percent, presets, setPercent };
}

export function usePhotoWheel(
  canvas: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  setStep: ReturnType<typeof usePhotoZoom>['setStep'],
) {
  useLayoutEffect(() => {
    const viewport = canvas.current;
    if (!viewport || !enabled) return;
    let lastTime = -Infinity;
    let lastDirection = 0;
    let distance = 0;
    function wheel(event: WheelEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;
      event.preventDefault();
      const direction = -Math.sign(event.deltaY);
      const newGesture = direction !== lastDirection || event.timeStamp - lastTime > 160;
      lastTime = event.timeStamp;
      lastDirection = direction;
      distance += Math.abs(event.deltaY);
      if (!newGesture && event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && distance < 40) return;
      distance = 0;
      setStep((step) => step + direction);
    }
    viewport.addEventListener('wheel', wheel, { passive: false });
    return () => viewport.removeEventListener('wheel', wheel);
  }, [canvas, enabled, setStep]);
}

function resizePhoto(viewport: HTMLElement, frame: HTMLElement, width: number, height: number) {
  const centerX =
    frame.clientWidth > viewport.clientWidth
      ? (viewport.scrollLeft + viewport.clientWidth / 2) / frame.clientWidth
      : 0.5;
  const centerY =
    frame.clientHeight > viewport.clientHeight
      ? (viewport.scrollTop + viewport.clientHeight / 2) / frame.clientHeight
      : 0.5;
  frame.style.width = `${width}px`;
  frame.style.height = `${height}px`;
  viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2;
  viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2;
}

export function usePhotoMotion(
  asset: AssetSummary,
  origin: PhotoOrigin | undefined,
  onClose: () => void,
  closeHandleRef: RefObject<(() => void) | null>,
  canvas: RefObject<HTMLDivElement | null>,
  zoom: number,
  measureZoom: (fit: number, resized: boolean) => void,
) {
  const turns = asset.rotation?.turns ?? 0;
  const frame = useRef<HTMLDivElement>(null);
  const callback = useRef(onClose);
  useLayoutEffect(() => {
    callback.current = onClose;
  }, [onClose]);
  useLayoutEffect(() => {
    const element = frame.current;
    const viewport = canvas.current;
    if (!element || !viewport) return;
    const fallbackRatio =
      asset.width && asset.height
        ? asset.width / asset.height
        : origin
          ? origin.rect.width / origin.rect.height
          : 1;
    const fit = (resized: boolean) => {
      const image = loadedPhoto(viewport);
      const sideways = turns % 2 !== 0;
      const sourceRatio = image ? image.naturalWidth / image.naturalHeight : fallbackRatio;
      const ratio = sideways ? 1 / sourceRatio : sourceRatio;
      const fittedWidth = Math.min(viewport.offsetWidth, viewport.offsetHeight * ratio);
      if (!fittedWidth) return;
      const sourceWidth = sideways
        ? (image?.naturalHeight ?? asset.height)
        : (image?.naturalWidth ?? asset.width);
      const width = fittedWidth * zoom;
      if (sourceWidth) {
        measureZoom(fittedWidth / sourceWidth, resized);
      }
      element.style.imageRendering =
        zoom > 1 && sourceWidth && width >= sourceWidth * 2 ? 'pixelated' : 'auto';
      resizePhoto(viewport, element, width, width / ratio);
    };
    const loaded = () => fit(false);
    fit(false);
    const observer = new ResizeObserver(() => fit(true));
    observer.observe(viewport, { box: 'border-box' });
    viewport.addEventListener('load', loaded, true);
    return () => {
      observer.disconnect();
      viewport.removeEventListener('load', loaded, true);
    };
  }, [asset.width, asset.height, origin, canvas, zoom, measureZoom, turns]);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    let animation: Animation | null = null;
    let disposed = false;
    let closing = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const viewer = element.closest<HTMLElement>('.photo-viewer');
    function finish() {
      if (disposed) return;
      clearTimeout(timeout);
      animation?.cancel();
      viewer?.setAttribute('data-motion', 'open');
    }
    if (origin) {
      viewer?.setAttribute('data-motion', 'opening');
      animation = motion(element, origin.rect, true);
      if (animation) {
        void animation.finished.then(finish, () => {});
        timeout = setTimeout(
          finish,
          Number(animation.effect?.getComputedTiming().duration || 250) + 100,
        );
      } else finish();
    } else finish();
    closeHandleRef.current = () => {
      if (closing) return;
      closing = true;
      clearTimeout(timeout);
      const painted = getComputedStyle(element);
      const current = { transform: painted.transform, opacity: painted.opacity };
      animation?.cancel();
      viewer?.setAttribute('data-motion', 'closing');
      const destination = tileOrigin(asset.id);
      animation = motion(element, destination?.rect, false, current);
      let finished = false;
      const closed = () => {
        if (!disposed && !finished) {
          finished = true;
          clearTimeout(timeout);
          callback.current();
        }
      };
      if (animation) {
        void animation.finished.then(closed, () => {});
        // Native occlusion may suspend an animation's completion notification.
        timeout = setTimeout(
          closed,
          Number(animation.effect?.getComputedTiming().duration || 150) + 70,
        );
      } else closed();
    };
    return () => {
      disposed = true;
      closeHandleRef.current = null;
      clearTimeout(timeout);
      animation?.cancel();
    };
  }, [asset.id, origin, closeHandleRef]);
  return frame;
}
