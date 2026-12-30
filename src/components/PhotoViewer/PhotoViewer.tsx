import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { isVideo } from '../../library/media-details';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { Box, Heading, HStack, Text, chakra, IconButton, type Menu } from '@chakra-ui/react';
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
  useEffectEvent,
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
  type NamedFace,
  type PhotoWheelAction,
  type ThumbnailResult,
} from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import { metadata } from '../../metadata/ipc';
import { photoTransform } from '../../library/photoRotation';
import { nearbyPhotos, useViewerNeighbors } from '@/hooks/use-viewer-neighbors';
import { useViewerDetail } from '@/hooks/use-viewer-detail';
import { Inspector } from '@/components/Inspector';
import { VideoPlayer } from '@/components/VideoPlayer';
import { OriginalPhoto } from '@/components/OriginalPhoto';
import { FavoriteHeart } from '@/components/FavoriteHeart';
import { ViewerControls } from '@/components/ViewerControls';
import { ViewerHeader } from './components/ViewerHeader';
import { ShareDialog } from '@/components/ShareDialog';
import { useViewerActions, useViewerFullscreen } from './use-viewer-actions';
import { FaceNames } from './components/FaceNames';
import { PhotoMinimap } from './components/PhotoMinimap';
import { previewEdges, previewKey, previewUrl, usePreviews } from '../../library/previews';

type ViewerMenu = 'options' | 'open-with' | 'zoom';

export function PhotoViewer({
  catalogId = null,
  initial,
  wheelAction = 'zoom',
  pageAssets,
  query,
  status,
  onClose,
  onAnnotate,
  onRotated,
  onError,
  origin,
}: {
  initial: AssetSummary;
  catalogId?: string | null;
  wheelAction?: PhotoWheelAction;
  origin?: PhotoOrigin | undefined;
  pageAssets: AssetSummary[];
  query: AssetQuery;
  status: LibraryStatus;
  onClose: () => void;
  onAnnotate: (patch: AnnotationPatch, id?: string) => Promise<void>;
  onRotated: () => Promise<void>;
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
  const [sharing, setSharing] = useState(false);
  const video = isVideo(asset);
  const assetKey = `${asset.id}:${asset.revision}`;
  const zoom = usePhotoZoom(assetKey);
  const [savingRotation, setSavingRotation] = useState<string | null>(null);
  const rotating = savingRotation === assetKey;
  const root = status.roots.find((item) => item.id === asset.rootId);
  const managed = root?.mode === 'managed';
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
  const [info, setInfo] = useState(Boolean(query.metadataIssue));
  const [showNames, setShowNames] = useState(true);
  const details = useViewerDetail(
    asset,
    status.revision,
    info || (!video && asset.tags.length > 0),
    onError,
  );
  const inspectorScroll = useRef(0);
  const [filmstrip, setFilmstrip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const stopCelebration = useCallback(() => setCelebrate(null), []);
  const [slideshow, setSlideshow] = useState(false);
  const [activeMenu, setActiveMenu] = useState<ViewerMenu | null>(null);
  function menuProps(name: ViewerMenu): Pick<Menu.RootProps, 'open' | 'onOpenChange'> {
    return {
      open: activeMenu === name,
      onOpenChange({ open }) {
        if (open) {
          setSlideshow(false);
          setActiveMenu(name);
        } else {
          setActiveMenu((current) => (current === name ? null : current));
        }
      },
    };
  }
  const fullscreen = useViewerFullscreen(onError);
  const textButton = useRef<HTMLButtonElement>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);
  const { context, retry: retryNavigation } = useViewerNeighbors(asset.id, query);
  const nearby = nearbyPhotos(pageAssets, asset, context?.data).map((item) =>
    item.id === asset.id ? asset : item,
  );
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
  const imageReady = originalReady || bestEdge !== undefined;
  const edge = rotating || video || !bestEdge || bestEdge < 256 ? undefined : bestEdge;
  const actions = useViewerActions(asset, edge, root?.displayPath);
  const { reset } = actions;
  const { setStep } = zoom;
  function navigate(next: AssetSummary, automatic = false) {
    if (!automatic) setSlideshow(false);
    reset();
    setCelebrate(null);
    setActionError(null);
    setStep(0);
    setOriginalReadyKey(null);
    setAsset(next);
  }
  const advance = useEffectEvent((next: AssetSummary) => navigate(next, true));
  const next = context?.data?.next;
  const playing = !video && slideshow && !context?.error && (!context?.data || !!next);
  useEffect(() => {
    if (!playing || !next) return;
    const timer = window.setTimeout(() => advance(next), 4000);
    return () => window.clearTimeout(timer);
  }, [playing, next]);
  function closeText() {
    reset();
    textButton.current?.focus();
  }
  function closeInfo() {
    setInfo(false);
    infoButton.current?.focus();
  }
  function keyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (sharing) return;
    if (document.fullscreenElement) return;
    if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
    // The menu can be open before the portal has taken focus or installed
    // its Escape listener, especially during a native full-screen transition.
    if (activeMenu) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveMenu(null);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (fullscreen.active) void fullscreen.toggle();
      else if (actions.textOpen) closeText();
      else if (info) closeInfo();
      else if (playing) setSlideshow(false);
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
  async function rotate(direction: 'left' | 'right') {
    if (savingRotation || busy) return;
    setSlideshow(false);
    reset();
    setSavingRotation(assetKey);
    setActionError(null);
    try {
      const rotation = await metadata(
        {
          kind: 'rotate_photo',
          asset_id: asset.id,
          expected_revision: asset.revision,
          expected_version: asset.rotation?.version ?? 0,
          direction,
        },
        'rotation',
      );
      if (currentAssetIdRef.current === asset.id) {
        zoom.setStep(0);
        setAsset((current) =>
          current.id === asset.id && current.revision === asset.revision
            ? { ...current, rotation }
            : current,
        );
      }
      void onRotated().catch(onError);
    } catch (error) {
      if (dialog.current && currentAssetIdRef.current === asset.id)
        setActionError({
          id: asset.id,
          message: `Could not confirm rotation. ${errorMessage(error)}`,
        });
      else onError(error);
    } finally {
      setSavingRotation(null);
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
  const notice =
    context?.error ??
    (actionError?.id === asset.id ? actionError.message : null) ??
    (actions.notice?.error ? actions.notice.message : null);
  const rotationStatus = rotating
    ? 'Saving rotation…'
    : !asset.rotation
      ? null
      : asset.rotation.sourceChanged
        ? 'Photo changed. Previous rotation not applied.'
        : managed
          ? 'Rotation saved in catalog only. File editing is disabled.'
          : 'Rotation saved in catalog only.';
  return (
    <chakra.dialog
      open
      className="photo-viewer"
      data-fullscreen={fullscreen.active}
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
        '&[data-fullscreen=true]': {
          position: 'fixed',
          width: '100vw',
          height: '100dvh',
          zIndex: 'modal',
        },
        '&[open]': { display: 'flex', flexDirection: 'column' },
        ...(video &&
          fullscreen.active && {
            '& :is(.viewer-toolbar, .viewer-actions, .viewer-previous, .viewer-next, .viewer-filmstrip, .inspector)':
              { display: 'none' },
          }),
        '&::backdrop': { background: '{colors.bg.sidebar}' },
        '& .inspector': {
          flex: '0 0 clamp(220px, 39%, 320px)',
          minHeight: '0',
          minWidth: '0',
          overflowY: 'auto',
          borderLeft: '1px solid {colors.border}',
          padding: 'clamp(10px, 2cqw, 18px)',
          background: '{colors.bg.panel}',
          '& .section-heading': { gap: '1', flexWrap: 'wrap' },
          '& form, & input, & textarea': { maxWidth: '100%', minWidth: 0 },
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
      // The WebView menu would offer to share or copy private media addresses
      // (original.localhost). Text fields keep it for copy and paste.
      onContextMenu={(event) => {
        if (!(event.target as Element).closest('input, textarea')) event.preventDefault();
      }}
    >
      {sharing && (
        <ShareDialog
          catalogId={catalogId}
          source={{
            kind: 'photo',
            id: asset.id,
            revision: asset.revision,
            rotation_version: asset.rotation?.version ?? 0,
          }}
          onClose={() => setSharing(false)}
        />
      )}
      <ViewerHeader
        onShare={() => {
          setActiveMenu(null);
          setSharing(true);
        }}
        video={video}
        faceNames={
          details.faces?.length
            ? { visible: showNames, toggle: () => setShowNames((shown) => !shown) }
            : null
        }
        name={asset.name}
        status={actions.notice && !actions.notice.error ? actions.notice.message : rotationStatus}
        fullscreen={fullscreen}
        actions={actions}
        edge={edge}
        openWithMenu={menuProps('open-with')}
        optionsMenu={menuProps('options')}
        closeButton={closeButton}
        onClose={requestClose}
      />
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
        className="viewer-body"
        css={{
          display: 'flex',
          flex: '1',
          minHeight: '0',
          position: 'relative',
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
            {fullscreen.active && <FullscreenHint />}
            <IconButton
              variant="outline"
              appearance="none"
              type="button"
              className="viewer-previous"
              css={{
                position: 'absolute',
                zIndex: '2',
                top: 'calc(50% - 20px)',
                bg: 'photo.controlBg',
                color: 'photo.controlFg',
                border: '0',
                borderRadius: '50%',
                _hover: { bg: 'photo.controlHover' },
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
              <AppIcon icon={ChevronLeft} size={20} />
            </IconButton>
            {video ? (
              <VideoPlayer
                fullscreen={fullscreen}
                pauseRef={actions.pauseVideo}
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
                wheelZoom={imageReady && wheelAction === 'zoom'}
                onOriginalReady={originalReadiness}
                faces={showNames ? details.faces : undefined}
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
                top: 'calc(50% - 20px)',
                bg: 'photo.controlBg',
                color: 'photo.controlFg',
                border: '0',
                borderRadius: '50%',
                _hover: { bg: 'photo.controlHover' },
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
              <AppIcon icon={ChevronRight} size={20} />
            </IconButton>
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
            details={details}
            onClose={closeInfo}
            reviewing={Boolean(query.metadataIssue)}
            scrollPosition={inspectorScroll}
            onScrollPosition={(offset) => {
              inspectorScroll.current = offset;
            }}
            onSaved={async () => {
              await onRotated().catch(onError);
              if (dialog.current && currentAssetIdRef.current === asset.id) requestClose();
            }}
            onAnnotate={onAnnotate}
          />
        )}
        {actions.textOpen && (
          <Box as="aside" className="inspector" aria-label="Recognized text" overflowY="auto">
            <HStack justify="space-between" mb="3">
              <Heading as="h3" fontSize="sm">
                Recognized text
              </Heading>
              <IconButton
                aria-label="Close recognized text"
                type="button"
                variant="outline"
                onClick={closeText}
              >
                <AppIcon icon={X} />
              </IconButton>
            </HStack>
            <Text fontSize="xs" color="fg.muted" mb="4">
              Detected locally from the preview. Select text to copy it.
            </Text>
            {actions.pending === 'recognize_text' || !actions.text ? (
              <Text role="status">
                {actions.pending === 'recognize_text' ? 'Recognizing text…' : 'No text found.'}
              </Text>
            ) : (
              <Text userSelect="text" whiteSpace="pre-wrap" overflowWrap="anywhere" dir="auto">
                {actions.text}
              </Text>
            )}
          </Box>
        )}
      </Box>
      <ViewerControls
        asset={asset}
        zoom={zoom}
        imageReady={imageReady}
        rotationDisabled={busy || savingRotation !== null || video}
        managed={managed}
        onRotate={rotate}
        info={info}
        filmstrip={filmstrip}
        onInfo={() => {
          setSlideshow(false);
          reset();
          setInfo((value) => !value);
        }}
        onFilmstrip={() => setFilmstrip((value) => !value)}
        infoButtonRef={infoButton}
        playing={playing}
        canPlay={!video && !!next}
        onPlay={() => {
          reset();
          setInfo(false);
          setSlideshow(!playing);
        }}
        zoomMenu={menuProps('zoom')}
        textOpen={actions.textOpen}
        textButtonRef={textButton}
        onText={() => {
          setSlideshow(false);
          setInfo(false);
          if (actions.textOpen) closeText();
          else void actions.run('recognize_text');
        }}
        textDisabled={!edge || !!actions.pending}
        favorite={
          <FavoriteHeart
            key={asset.id}
            favorite={asset.favorite}
            busy={busy || rotating}
            animate={celebrate === asset.id}
            onClick={() => void favorite()}
            onAnimationEnd={stopCelebration}
          />
        }
      />
    </chakra.dialog>
  );
}

function PhotoStage({
  asset,
  zoom: controls,
  wheelZoom,
  onOriginalReady,
  faces,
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
  faces: NamedFace[] | undefined;
  onRetry: () => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const { scale: zoom, measure: measureZoom, setStep } = controls;
  usePhotoWheel(canvas, wheelZoom, setStep);
  const frame = usePhotoMotion(asset, origin, onClose, closeHandleRef, canvas, zoom, measureZoom);
  const turns = asset.rotation?.turns ?? 0;
  const sideways = turns % 2 !== 0;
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
          _focusVisible: { outline: '2px solid {colors.brand.solid}', outlineOffset: '-2px' },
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
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Box
            className="viewer-image-frame"
            css={{
              flex: 'none',
              position: 'relative',
              transformOrigin: 'top left',
              containerType: 'size',
              overflow: sideways ? 'clip' : 'visible',
              // Rotate only the images so notices and retry actions stay upright.
              '& .original-photo img': {
                objectFit: 'contain',
                display: 'block',
                ...photoTransform(turns),
              },
            }}
            ref={frame}
          >
            <OriginalPhoto
              onReady={onOriginalReady}
              initialSrc={origin?.src}
              asset={asset}
              results={results}
              transportError={transportError}
              onRetry={onRetry}
            >
              {faces?.length ? <FaceNames faces={faces} /> : null}
            </OriginalPhoto>
          </Box>
        </Box>
      </Box>
      {zoom > 1 && <PhotoMinimap canvas={canvas} turns={turns} />}
    </Box>
  );
}

function FullscreenHint() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 3000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <Text
      role="status"
      position="absolute"
      top="4"
      left="50%"
      transform="translateX(-50%)"
      zIndex="2"
      pointerEvents="none"
      bg="photo.controlHover"
      color="photo.controlFg"
      borderRadius="control"
      px="4"
      py="2"
      m="0"
      fontSize="sm"
      whiteSpace="nowrap"
    >
      Press Esc to exit full screen
    </Text>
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
    <CachedPreviewImage
      src={previewUrl(asset, edge)}
      alt=""
      rotate={`${(asset.rotation?.turns ?? 0) * 90}deg`}
      onError={() => setFailed(true)}
    />
  );
}
