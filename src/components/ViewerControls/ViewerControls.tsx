import { ZoomOut, ZoomIn, Maximize, Info, Film } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Box, Text, IconButton } from '@chakra-ui/react';
import type { ReactNode, RefObject } from 'react';
import type { usePhotoZoom } from '../../library/viewerMotion';

export function ViewerControls({
  zoom,
  canZoom,
  video = false,
  info,
  filmstrip,
  onInfo,
  onFilmstrip,
  infoButtonRef,
  favorite,
}: {
  zoom: ReturnType<typeof usePhotoZoom>;
  canZoom: boolean;
  video?: boolean;
  info: boolean;
  filmstrip: boolean;
  onInfo: () => void;
  onFilmstrip: () => void;
  infoButtonRef: RefObject<HTMLButtonElement | null>;
  favorite: ReactNode;
}) {
  return (
    <Box
      className={video ? 'viewer-controls' : 'viewer-controls viewer-zoom'}
      css={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'nowrap',
        gap: '4px',
        width: 'max-content',
        maxWidth: '100%',
        padding: '8px',
        borderRadius: '12px',
        background: '{colors.bg.panel}',
        boxShadow: '0 6px 24px rgb(0 0 0 / 0.28)',
        '& button:hover:not(:disabled)': {
          background: '{colors.border}',
          color: '{colors.brand.solid}',
        },
        "& button[aria-pressed='true']": {
          background: '{colors.border}',
          color: '{colors.brand.solid}',
        },
        "& input[type='range']": {
          width: 'clamp(40px, 6vw, 80px)',
          minWidth: '24px',
          minHeight: '24px',
          margin: '0',
          padding: '0',
          border: '0',
          background: 'transparent',
          accentColor: '{colors.brand.solid}',
        },
      }}
      role="group"
      aria-label={video ? 'Video actions' : 'Photo controls'}
    >
      {!video && (
        <>
          <IconButton
            unstyled
            type="submit"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoom.step === 0 || !canZoom}
            onClick={() => zoom.setStep(zoom.step - 1)}
          >
            <AppIcon icon={ZoomOut} size={20} />
          </IconButton>
          <input
            type="range"
            aria-label="Preview zoom"
            aria-valuetext={zoom.step === 0 ? 'Fit image' : `${Number(zoom.scale.toFixed(2))}×`}
            min="0"
            max={zoom.maxStep}
            step="1"
            value={zoom.step}
            disabled={!canZoom}
            onChange={(event) => zoom.setStep(Number(event.target.value))}
          />
          <IconButton
            unstyled
            type="submit"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoom.step === zoom.maxStep || !canZoom}
            onClick={() => zoom.setStep(zoom.step + 1)}
          >
            <AppIcon icon={ZoomIn} size={20} />
          </IconButton>
          <IconButton
            unstyled
            type="submit"
            aria-label="Fit image"
            title="Fit image"
            onClick={() => zoom.setStep(0)}
          >
            <AppIcon icon={Maximize} size={20} />
          </IconButton>
          <Text
            as="span"
            className="viewer-control-divider"
            css={{ height: '24px', borderLeft: '1px solid {colors.border}', margin: '0 4px' }}
            aria-hidden="true"
          />
        </>
      )}
      {favorite}
      <IconButton
        unstyled
        type="submit"
        ref={infoButtonRef}
        aria-label="Info"
        title={video ? 'Video information' : 'Photo information'}
        aria-pressed={info}
        onClick={onInfo}
      >
        <AppIcon icon={Info} size={20} />
      </IconButton>
      <IconButton
        unstyled
        type="submit"
        aria-label="Filmstrip"
        title={filmstrip ? 'Hide filmstrip' : 'Show filmstrip'}
        aria-pressed={filmstrip}
        onClick={onFilmstrip}
      >
        <AppIcon icon={Film} size={20} />
      </IconButton>
    </Box>
  );
}
