import {
  ChevronDown,
  GalleryThumbnails,
  Info,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ScanText,
  ZoomIn,
  ZoomOut,
  HardDrive,
  Scaling,
} from 'lucide-react';
import { viewerBar, viewerButtons, viewerMenu } from './viewer-styles';
import { AppIcon } from '@/components/AppIcon';
import { Box, Field, HStack, IconButton, Menu, Portal, Text, Button } from '@chakra-ui/react';
import type { ReactNode, RefObject } from 'react';
import type { AssetSummary } from '../../bindings';
import { isVideo } from '../../library/media-details';
import { fileSize } from '../../library/model';
import { displayDimensions } from '../../library/photoRotation';
import type { usePhotoZoom } from '../../library/viewerMotion';

type Zoom = ReturnType<typeof usePhotoZoom>;

export function ViewerControls({
  asset,
  zoom,
  imageReady,
  rotationDisabled,
  managed,
  onRotate,
  info,
  filmstrip,
  onInfo,
  onFilmstrip,
  infoButtonRef,
  favorite,
  playing,
  canPlay,
  onPlay,
  textOpen,
  textButtonRef,
  onText,
  textDisabled,
  zoomMenu,
}: {
  asset: AssetSummary;
  zoom: Zoom;
  imageReady: boolean;
  rotationDisabled: boolean;
  managed: boolean;
  onRotate: (direction: 'left' | 'right') => void;
  info: boolean;
  filmstrip: boolean;
  onInfo: () => void;
  onFilmstrip: () => void;
  infoButtonRef: RefObject<HTMLButtonElement | null>;
  favorite: ReactNode;
  playing: boolean;
  canPlay: boolean;
  onPlay: () => void;
  textOpen: boolean;
  textButtonRef: RefObject<HTMLButtonElement | null>;
  onText: () => void;
  textDisabled: boolean;
  zoomMenu: Pick<Menu.RootProps, 'open' | 'onOpenChange'>;
}) {
  const video = isVideo(asset);
  const rotationScope = managed
    ? 'Saves in the catalog only. Editing managed files is disabled in this build.'
    : 'Saves in the catalog only. The original stays unchanged.';
  const { width, height } = displayDimensions(asset);
  const dimensions = width && height ? `${width} × ${height}` : 'Unknown dimensions';
  const format = (asset.detectedFormat || asset.extension || 'Unknown').toUpperCase();
  const size = fileSize(asset.bytes);
  return (
    <Box className="viewer-actions" flexShrink={0} css={{ containerType: 'inline-size' }}>
      <Box
        className={video ? 'viewer-controls' : 'viewer-controls viewer-zoom'}
        role="group"
        aria-label={video ? 'Video actions' : 'Photo controls'}
        css={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          position: 'relative',
          minHeight: '44px',
          '& button[type]': { minWidth: '44px', height: '44px' },
          px: '2',
          gap: '2',
          color: 'photo.controlFg',
          bg: viewerBar,
          ...viewerButtons,
          '& .viewer-favorite': {
            '--like-color': '{colors.photo.controlFg}',
            '--like-fill': '150ms',
            '--like-pop': '800ms',
            '--like-pop-ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
            '--like-ease': 'var(--ui-ease)',
            _motionReduce: { '--like-pop': '0ms' },
            '& .t-like-icon': { transform: 'scale(0.74)' },
          },
          '& .viewer-file-info': {
            display: 'flex',
            alignItems: 'center',
            minWidth: 0,
            gap: '2',
            color: 'neutral.200',
            fontSize: 'xs',
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            '& > span': { display: 'inline-flex', gap: '1.5', alignItems: 'center' },
            '& > span + span': {
              borderLeft: '1px solid {colors.neutral.500}',
              paddingLeft: '2',
            },
          },
          '& .viewer-leading': { display: 'flex', alignItems: 'center', gap: '2', minWidth: 0 },
          '@container (max-width: 990px)': {
            gridTemplateColumns: 'auto 1fr auto',
            gap: '1',
            '& .viewer-file-info svg': { display: 'none' },
            '& .viewer-file-info': { gap: '1.5' },
          },
          '@container (max-width: 880px)': {
            gridTemplateColumns: '1fr auto',
            rowGap: '0',
            '& .viewer-leading': { gridColumn: '1 / -1', justifyContent: 'space-between' },
            '& .viewer-file-info': { paddingRight: '2' },
          },
          '@container (min-width: 448px) and (max-width: 545px)': {
            '& .viewer-photo-tools, & .viewer-zoom-tools': { gap: 0 },
            '&.viewer-zoom .viewer-favorite': { position: 'absolute', left: '7.5rem', top: 0 },
            '& .viewer-dropdown': { px: '1', gap: '1' },
          },
          '@container (max-width: 447px)': {
            gridTemplateColumns: '1fr',
            '& .viewer-zoom-tools': { justifySelf: 'center' },
          },
        }}
      >
        <Box className="viewer-leading">
          <HStack gap="1">
            <IconButton
              unstyled
              type="button"
              aria-label="Filmstrip"
              title={filmstrip ? 'Hide thumbnails' : 'Show thumbnails'}
              aria-pressed={filmstrip}
              onClick={onFilmstrip}
            >
              <AppIcon icon={GalleryThumbnails} />
            </IconButton>
            {!video && (
              <IconButton
                unstyled
                type="button"
                aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                title={playing ? 'Pause slideshow' : 'Play slideshow'}
                disabled={!playing && !canPlay}
                onClick={onPlay}
              >
                <AppIcon icon={playing ? Pause : Play} />
              </IconButton>
            )}
          </HStack>
          <Box className="viewer-file-info" role="group" aria-label="File information">
            <Text as="span" truncate maxW="5rem" title={format}>
              {format}
            </Text>
            <Text as="span" title="Image dimensions">
              <AppIcon icon={Scaling} size={13} />
              {dimensions}
            </Text>
            <Text as="span" title="File size">
              <AppIcon icon={HardDrive} size={13} />
              {size}
            </Text>
          </Box>
        </Box>
        <HStack className="viewer-photo-tools" gap="1" justify="center">
          {favorite}
          <IconButton
            unstyled
            type="button"
            ref={infoButtonRef}
            aria-label="Info"
            title={video ? 'Video information' : 'Photo metadata'}
            aria-pressed={info}
            onClick={onInfo}
          >
            <AppIcon icon={Info} />
          </IconButton>
          {!video && (
            <>
              <IconButton
                unstyled
                type="button"
                ref={textButtonRef}
                aria-label="Recognize text"
                title={
                  textDisabled
                    ? 'A cached preview is needed for text recognition'
                    : 'Select text in this photo (OCR)'
                }
                aria-pressed={textOpen}
                disabled={textDisabled && !textOpen}
                onClick={onText}
              >
                <AppIcon icon={ScanText} />
              </IconButton>
              <IconButton
                unstyled
                type="button"
                aria-label="Rotate left"
                title={`Rotate left 90°. ${rotationScope}`}
                disabled={!imageReady || rotationDisabled}
                onClick={() => onRotate('left')}
              >
                <AppIcon icon={RotateCcw} />
              </IconButton>
              <IconButton
                unstyled
                type="button"
                aria-label="Rotate right"
                title={`Rotate right 90°. ${rotationScope}`}
                disabled={!imageReady || rotationDisabled}
                onClick={() => onRotate('right')}
              >
                <AppIcon icon={RotateCw} />
              </IconButton>
            </>
          )}
        </HStack>
        {!video && <ZoomTools zoom={zoom} enabled={imageReady} zoomMenu={zoomMenu} />}
      </Box>
    </Box>
  );
}

function ZoomTools({
  zoom,
  enabled,
  zoomMenu,
}: {
  zoom: Zoom;
  enabled: boolean;
  zoomMenu: Pick<Menu.RootProps, 'open' | 'onOpenChange'>;
}) {
  return (
    <HStack className="viewer-zoom-tools" gap="1" justifySelf="end">
      <Menu.Root positioning={{ placement: 'top-end' }} {...zoomMenu}>
        <Menu.Trigger asChild>
          <Button
            unstyled
            type="button"
            aria-label={`Zoom level, ${zoom.percent}%`}
            title="Zoom level"
            disabled={!enabled}
            className="viewer-dropdown"
            px="2"
            gap="2"
            fontSize="xs"
            fontVariantNumeric="tabular-nums"
          >
            {zoom.percent}% <AppIcon icon={ChevronDown} size={14} />
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner zIndex="popover">
            <Menu.Content aria-label="Zoom levels" minW="9rem" css={viewerMenu}>
              <Menu.Item value="fit" onClick={() => zoom.setStep(0)}>
                Fit to canvas
              </Menu.Item>
              {zoom.presets.map((value) => (
                <Menu.Item key={value} value={String(value)} onClick={() => zoom.setPercent(value)}>
                  {value}%
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <IconButton
        unstyled
        type="button"
        aria-label="Zoom out"
        title="Zoom out"
        disabled={zoom.step === 0 || !enabled}
        onClick={() => zoom.setStep(zoom.step - 1)}
      >
        <AppIcon icon={ZoomOut} />
      </IconButton>
      <Field.Root
        width="auto"
        flex="1"
        minW="3rem"
        css={{
          '& input': {
            width: 'clamp(48px, 9cqw, 150px)',
            minHeight: '24px',
            margin: 0,
            accentColor: 'color-mix(in srgb, {colors.prism.violet} 35%, {colors.photo.controlFg})',
            cursor: 'pointer',
          },
        }}
      >
        <Field.Label srOnly>Preview zoom</Field.Label>
        <input
          type="range"
          aria-label="Preview zoom"
          aria-valuetext={zoom.step === 0 ? 'Fit image' : `${zoom.percent}%`}
          min="0"
          max={zoom.maxStep}
          step="1"
          value={zoom.step}
          disabled={!enabled}
          onChange={(e) => zoom.setStep(Number(e.target.value))}
        />
      </Field.Root>
      <IconButton
        unstyled
        type="button"
        aria-label="Zoom in"
        title="Zoom in"
        disabled={zoom.step === zoom.maxStep || !enabled}
        onClick={() => zoom.setStep(zoom.step + 1)}
      >
        <AppIcon icon={ZoomIn} />
      </IconButton>
      <IconButton
        unstyled
        type="button"
        aria-label="Fit image"
        title="Fit image to canvas"
        onClick={() => zoom.setStep(0)}
      >
        <AppIcon icon={Maximize} />
      </IconButton>
    </HStack>
  );
}
