import { X, ArrowLeft, ArrowRight } from 'lucide-react';
import { isVideo } from '../../library/media-details';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { Box, Heading, Text, chakra, IconButton } from '@chakra-ui/react';
import {
  usePhotoMotion,
  usePhotoWheel,
  usePhotoZoom,
  type PhotoOrigin,
} from '../../library/viewerMotion';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  VIEWER_EDGE,
  type AnnotationPatch,
  type AssetQuery,
  type AssetSummary,
  type LibraryStatus,
  type PhotoWheelAction,
  type ThumbnailResult,
} from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import { nearbyPhotos, useViewerNeighbors } from '@/hooks/use-viewer-neighbors';
import { Inspector } from '@/components/Inspector';
import { VideoPlayer } from '@/components/VideoPlayer';
import { OriginalPhoto } from '@/components/OriginalPhoto';
import { FavoriteHeart } from '@/components/FavoriteHeart';
import { ViewerControls } from '@/components/ViewerControls';
import { PhotoMinimap } from './components/PhotoMinimap';
import { previewEdges, previewKey, previewUrl, usePreviews } from '../../library/previews';

export function PhotoViewer({
  initial,
  wheelAction = 'zoom',
  pageAssets,
  query,
  status,
  onClose,
  onAnnotate,
  onError,
  origin,
}: {
  initial: AssetSummary;
  wheelAction?: PhotoWheelAction;
  origin?: PhotoOrigin | undefined;
  pageAssets: AssetSummary[];
  query: AssetQuery;
  status: LibraryStatus;
  onClose: () => void;
  onAnnotate: (patch: AnnotationPatch, id?: string) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<(() => void) | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  function requestClose() {
    if (video) onClose();
    else close.current?.();
  }
  const infoButton = useRef<HTMLButtonElement>(null);
  const [asset, setAsset] = useState(initial);
  const video = isVideo(asset);
  const assetKey = `${asset.id}:${asset.revision}`;
  const zoom = usePhotoZoom(assetKey);
  const [originalReadyKey, setOriginalReadyKey] = useState<string | null>(null);
  const originalReady = originalReadyKey === assetKey;
  const originalReadiness = useCallback(
    (ready: boolean) => setOriginalReadyKey(ready ? assetKey : null),
    [assetKey],
  );
  const currentAssetIdRef = useRef(initial.id);
  useLayoutEffect(() => {
    currentAssetIdRef.current = asset.id;
  }, [asset.id]);
  const [info, setInfo] = useState(false);
  const [filmstrip, setFilmstrip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const stopCelebration = useCallback(() => setCelebrate(null), []);
  function navigate(next: AssetSummary) {
    setCelebrate(null);
    setActionError(null);
    zoom.setStep(0);
    setOriginalReadyKey(null);
    setAsset(next);
  }
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  const { context, retry: retryNavigation } = useViewerNeighbors(asset.id, query);
  const nearby = nearbyPhotos(pageAssets, asset, context?.data);
  const edges = video ? [512] : [VIEWER_EDGE, 512, 32];
  const keys = [
    ...edges.map((edge) => ({
      assetId: asset.id,
      revision: asset.revision,
      edge,
    })),
    ...(filmstrip
      ? nearby.map((item) => ({ assetId: item.id, revision: item.revision, edge: 256 }))
      : []),
  ];
  const previews = usePreviews(keys, onError);
  const current = keys.slice(0, edges.length).map((key) => previews.results[previewKey(key)]);
  const bestEdge = previewEdges(current)[0];
  const canZoom = originalReady || bestEdge !== undefined;
  function closeInfo() {
    setInfo(false);
    infoButton.current?.focus();
  }
  function keyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (document.fullscreenElement) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (info) closeInfo();
      else requestClose();
      return;
    }
    if (
      event.target instanceof HTMLVideoElement ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement
    )
      return;
    if (event.key === 'ArrowRight' && context?.data?.next) {
      event.preventDefault();
      navigate(context.data.next);
    }
    if (event.key === 'ArrowLeft' && context?.data?.previous) {
      event.preventDefault();
      navigate(context.data.previous);
    }
  }
  async function favorite() {
    setBusy(true);
    setActionError(null);
    try {
      await onAnnotate({ favorite: !asset.favorite, rating: null, tags: null }, asset.id);
      const detail = await libraryData({ kind: 'detail', asset_id: asset.id }, 'detail');
      setAsset((current) => (current.id === detail.asset.id ? detail.asset : current));
      if (detail.asset.favorite && currentAssetIdRef.current === detail.asset.id)
        setCelebrate(detail.asset.id);
    } catch (error) {
      setActionError({ id: asset.id, message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  const notice = context?.error ?? (actionError?.id === asset.id ? actionError.message : null);
  return (
    <chakra.dialog
      open
      className="photo-viewer"
      css={{
        containerType: 'inline-size',
        containerName: 'viewer',
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        padding: '0',
        margin: '0',
        border: '0',
        color: 'var(--stillharbour-colors-fg, {colors.fg})',
        background: '{colors.bg}',
        '&[open]': { display: 'flex', flexDirection: 'column' },
        '&::backdrop': { background: '{colors.bg.sidebar}' },
        '& .inspector': {
          width: '320px',
          flexShrink: '0',
          padding: '18px',
          background: '{colors.bg.panel}',
        },
        '@container viewer (max-width: 740px)': {
          '& .inspector': {
            borderLeft: '0',
            borderTop: '1px solid {colors.border}',
            width: '100%',
            maxHeight: '45%',
            minHeight: '0',
            flex: '0 1 45%',
            overflowY: 'auto',
          },
        },
        '--viewer-open-ms': '250',
        '--viewer-close-ms': '150',
        '--viewer-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: '5',
        overflow: 'hidden',
        "&[data-motion='closing'] .viewer-toolbar": { opacity: '0' },
        "&[data-motion='closing'] .viewer-status": { opacity: '0' },
        "&[data-motion='closing'] .viewer-zoom": { opacity: '0' },
        "&[data-motion='closing'] .viewer-minimap": { visibility: 'hidden' },
        "&[data-motion='opening'] .viewer-image-frame": { willChange: 'transform, opacity' },
        "&[data-motion='closing'] .viewer-image-frame": { willChange: 'transform, opacity' },
        "&[data-motion='opening'] .viewer-canvas": { overflow: 'visible' },
        "&[data-motion='closing'] .viewer-canvas": { overflow: 'visible' },
        "&[data-motion='closing']": { background: 'transparent' },
        "&[data-motion='closing'] .viewer-previous": { visibility: 'hidden' },
        "&[data-motion='closing'] .viewer-next": { visibility: 'hidden' },
        "&[data-motion='closing'] .viewer-filmstrip": { visibility: 'hidden' },
        "&[data-motion='closing'] .inspector": { visibility: 'hidden' },
        "&[data-motion='closing'] .viewer-actions": { opacity: '0' },
      }}
      aria-modal="false"
      ref={dialog}
      aria-label={video ? 'Video player' : 'Photo viewer'}
      onKeyDown={keyDown}
    >
      <chakra.header
        className="viewer-toolbar"
        css={{
          display: 'flex',
          gap: '10px',
          alignItems: 'center',
          minHeight: '64px',
          padding: '12px 20px',
          borderBottom: '1px solid {colors.border}',
          flexShrink: '0',
          '& h2': {
            flex: '1',
            minWidth: '0',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            fontSize: '13px',
            fontWeight: '500',
            margin: '0',
          },
          '@container viewer (max-width: 740px)': { paddingInline: '12px', gap: '6px' },
        }}
      >
        <Heading as="h2" unstyled title={asset.name}>
          <bdi>{asset.name}</bdi>
          {video && ' · Video'}
        </Heading>
        {!video && (
          <Button
            type="button"
            disabled
            title="Editing original files is unavailable here. Catalog edit recipes require the separate editing workflow."
          >
            Edit
          </Button>
        )}
        <IconButton
          variant="outline"
          appearance="none"
          type="button"
          className="viewer-back"
          css={{
            display: 'grid',
            placeItems: 'center',
            minWidth: '36px',
            minHeight: '36px',
            flexShrink: '0',
          }}
          ref={closeButton}
          onClick={requestClose}
          aria-label={video ? 'Close video player' : 'Close photo viewer'}
          title="Back to gallery"
        >
          <AppIcon icon={X} size={20} />
        </IconButton>
      </chakra.header>
      {notice && (
        <Box
          className="viewer-notice"
          css={{ padding: '10px 20px', fontSize: '12px' }}
          role="alert"
        >
          {notice}
          {context?.error && (
            <Button type="button" onClick={retryNavigation}>
              Retry navigation
            </Button>
          )}
        </Box>
      )}
      <Box
        className={`viewer-body ${info ? 'with-info' : ''}`}
        css={{
          display: 'flex',
          flex: '1',
          minHeight: '0',
          position: 'relative',
          '@container viewer (max-width: 740px)': {
            '&.with-info': { flexDirection: 'column' },
            '&.with-info .viewer-main': { minHeight: '214px' },
          },
        }}
      >
        <Box
          className="viewer-main"
          css={{
            display: 'flex',
            flexDirection: 'column',
            minWidth: '0',
            minHeight: '0',
            flex: '1',
          }}
        >
          <Box
            className="viewer-photo"
            css={{
              display: 'flex',
              flexDirection: video ? 'column' : 'row',
              position: 'relative',
              flex: '1',
              minHeight: '0',
            }}
          >
            <IconButton
              variant="outline"
              appearance="none"
              type="button"
              className="viewer-previous"
              css={{
                position: 'absolute',
                zIndex: '2',
                top: 'max(12px, calc(50% - 64px))',
                display: 'grid',
                placeItems: 'center',
                width: '40px',
                minHeight: '40px',
                padding: '8px',
                left: '12px',
              }}
              aria-label="Previous photo"
              title="Previous photo"
              disabled={!context?.data?.previous}
              onClick={() => {
                if (context?.data?.previous) navigate(context.data.previous);
              }}
            >
              <AppIcon icon={ArrowLeft} size={20} />
            </IconButton>
            {video ? (
              <VideoPlayer
                key={assetKey}
                asset={asset}
                poster={
                  bestEdge
                    ? previewUrl(asset, bestEdge)
                    : asset.id === initial.id
                      ? origin?.src
                      : undefined
                }
                onRetry={previews.retry}
              />
            ) : (
              <PhotoStage
                key={assetKey}
                asset={asset}
                origin={asset.id === initial.id ? origin : undefined}
                closeHandleRef={close}
                onClose={onClose}
                zoom={zoom}
                wheelZoom={canZoom && wheelAction === 'zoom'}
                onOriginalReady={originalReadiness}
                results={current}
                transportError={previews.error}
                onRetry={previews.retry}
              />
            )}
            <IconButton
              variant="outline"
              appearance="none"
              type="button"
              className="viewer-next"
              css={{
                position: 'absolute',
                zIndex: '2',
                top: 'max(12px, calc(50% - 64px))',
                display: 'grid',
                placeItems: 'center',
                width: '40px',
                minHeight: '40px',
                padding: '8px',
                right: '12px',
              }}
              aria-label="Next photo"
              title="Next photo"
              disabled={!context?.data?.next}
              onClick={() => {
                if (context?.data?.next) navigate(context.data.next);
              }}
            >
              <AppIcon icon={ArrowRight} size={20} />
            </IconButton>
            <Box
              className="viewer-actions"
              css={{
                '& .viewer-controls button': {
                  appearance: 'none',
                  color: '{colors.fg}',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: '0',
                  width: '44px',
                  minHeight: '44px',
                  padding: '8px',
                  border: '0',
                  background: 'transparent',
                },
                position: video ? 'static' : 'absolute',
                flexShrink: '0',
                py: video ? '2' : '0',
                inset: 'auto 16px 16px',
                zIndex: '3',
                display: 'flex',
                justifyContent: 'center',
                pointerEvents: 'none',
                '& .viewer-controls': { pointerEvents: 'auto' },
                '& .viewer-controls button.viewer-favorite': {
                  '--like-color': '{colors.fg.secondary}',
                  '--like-fill': '150ms',
                  '--like-pop': '800ms',
                  '--like-pop-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
                  '--like-ease': 'var(--ui-ease)',
                  display: 'grid',
                  placeItems: 'center',
                  width: '44px',
                  minHeight: '44px',
                  padding: '8px',
                  overflow: 'visible',
                },
                '@media (prefers-reduced-motion: reduce)': {
                  '& .viewer-controls button.viewer-favorite': { '--like-pop': '0ms' },
                },
              }}
            >
              <ViewerControls
                video={video}
                zoom={zoom}
                canZoom={canZoom}
                info={info}
                filmstrip={filmstrip}
                onInfo={() => setInfo((value) => !value)}
                onFilmstrip={() => setFilmstrip((value) => !value)}
                infoButtonRef={infoButton}
                favorite={
                  <FavoriteHeart
                    key={asset.id}
                    favorite={asset.favorite}
                    busy={busy}
                    animate={celebrate === asset.id}
                    onClick={() => void favorite()}
                    onAnimationEnd={stopCelebration}
                  />
                }
              />
            </Box>
          </Box>
          {filmstrip && (
            <ViewerFilmstrip
              assets={nearby}
              current={asset.id}
              previews={previews}
              onSelect={navigate}
            />
          )}
        </Box>
        {info && (
          <Inspector
            key={asset.id}
            id={asset.id}
            video={video}
            revision={status.revision}
            onClose={closeInfo}
            onAnnotate={onAnnotate}
            onError={onError}
          />
        )}
      </Box>
    </chakra.dialog>
  );
}

function PhotoStage({
  asset,
  zoom: controls,
  wheelZoom,
  onOriginalReady,
  onRetry,
  results,
  transportError,
  origin,
  onClose,
  closeHandleRef,
}: {
  asset: AssetSummary;
  origin: PhotoOrigin | undefined;
  onClose: () => void;
  closeHandleRef: import('react').RefObject<(() => void) | null>;
  results: (ThumbnailResult | undefined)[];
  transportError: string | null;
  zoom: ReturnType<typeof usePhotoZoom>;
  wheelZoom: boolean;
  onOriginalReady: (ready: boolean) => void;
  onRetry: () => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const { scale: zoom, measure: measureZoom, setStep } = controls;
  usePhotoWheel(canvas, wheelZoom, setStep);
  const frame = usePhotoMotion(asset, origin, onClose, closeHandleRef, canvas, zoom, measureZoom);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  function pan(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
    event.currentTarget.scrollTop = drag.current.top - (event.clientY - drag.current.y);
  }
  return (
    <Box
      className="photo-stage"
      css={{ flex: '1', minWidth: '0', minHeight: '0', display: 'flex', flexDirection: 'column' }}
    >
      <Box
        className={`viewer-canvas ${zoom > 1 ? 'is-zoomed' : ''}`}
        css={{
          '&:focus': { outline: 'none' },
          flex: '1',
          minWidth: '0',
          minHeight: '0',
          overflow: 'auto',
          position: 'relative',
          overscrollBehavior: 'contain',
          '&.is-zoomed': { cursor: 'grab', touchAction: 'none' },
          '&.is-zoomed:active': { cursor: 'grabbing' },
        }}
        ref={canvas}
        tabIndex={0}
        aria-label="Photo preview, drag to pan when zoomed"
        onPointerDown={(event) => {
          if (zoom <= 1) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            left: event.currentTarget.scrollLeft,
            top: event.currentTarget.scrollTop,
          };
        }}
        onPointerMove={pan}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <Box
          className="viewer-zoom-plane"
          css={{
            minWidth: '100%',
            minHeight: '100%',
            width: 'max-content',
            height: 'max-content',
            '& img': { width: '100%', height: '100%', objectFit: 'contain', display: 'block' },
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Box
            className="viewer-image-frame"
            css={{ flex: 'none', position: 'relative', transformOrigin: 'top left' }}
            ref={frame}
          >
            <OriginalPhoto
              onReady={onOriginalReady}
              initialSrc={origin?.src}
              asset={asset}
              results={results}
              transportError={transportError}
              onRetry={onRetry}
            />
          </Box>
        </Box>
      </Box>
      {zoom > 1 && <PhotoMinimap canvas={canvas} />}
    </Box>
  );
}

function ViewerFilmstrip({
  assets,
  current,
  previews,
  onSelect,
}: {
  assets: AssetSummary[];
  current: string;
  previews: ReturnType<typeof usePreviews>;
  onSelect: (asset: AssetSummary) => void;
}) {
  const strip = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    const revealCurrent = () => {
      const active = row.querySelector<HTMLElement>('[aria-current="true"]');
      if (!active) return;
      const item = active.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      if (item.left < bounds.left || item.right > bounds.right)
        row.scrollLeft += item.left - bounds.left + (item.width - bounds.width) / 2;
    };
    revealCurrent();
    const observer = new ResizeObserver(revealCurrent);
    observer.observe(row);
    return () => observer.disconnect();
  }, [current]);
  return (
    <chakra.nav
      ref={strip}
      className="viewer-filmstrip"
      css={{
        margin: '0',
        padding: '10px',
        display: 'flex',
        '& > button:first-of-type': { marginInlineStart: 'auto' },
        '& > button:last-of-type': { marginInlineEnd: 'auto' },
        gap: '4px',
        overflowX: 'auto',
        flexShrink: '0',
        borderTop: '1px solid {colors.border}',
        '& button': {
          padding: '2px !important',
          flex: '0 0 64px',
          width: '64px',
          height: '64px',
          borderRadius: '0 !important',
        },
        '& button[aria-current]': { borderColor: '{colors.brand.solid} !important' },
        '& img': { width: '100%', height: '100%', objectFit: 'contain' },
        '& span': {
          fontSize: 'xs',
          color: 'fg.secondary',
          fontWeight: '400',
          lineHeight: '1.25',
          whiteSpace: 'normal',
          textAlign: 'center',
          overflowWrap: 'anywhere',
        },
      }}
      aria-label="Nearby photos"
    >
      {assets.map((item) => (
        <Button
          type="button"
          key={item.id}
          aria-label={`View ${item.name}`}
          aria-current={item.id === current ? 'true' : undefined}
          onClick={() => onSelect(item)}
        >
          <FilmstripImage asset={item} previews={previews} />
        </Button>
      ))}
    </chakra.nav>
  );
}
function FilmstripImage({
  asset,
  previews,
}: {
  asset: AssetSummary;
  previews: ReturnType<typeof usePreviews>;
}) {
  const [failed, setFailed] = useState(false);
  const result =
    previews.results[previewKey({ assetId: asset.id, revision: asset.revision, edge: 256 })];
  const edge = previewEdges([result])[0];
  if (failed || (!edge && (result?.state === 'unavailable' || previews.error)))
    return (
      <Text as="span" title="Preview unavailable">
        No preview
      </Text>
    );
  if (!edge)
    return (
      <Text as="span" title="Preparing preview…">
        Loading
      </Text>
    );
  return (
    <CachedPreviewImage src={previewUrl(asset, edge)} alt="" onError={() => setFailed(true)} />
  );
}
