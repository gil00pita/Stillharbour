import { Film, Heart, RefreshCw, Square, SquareCheck } from 'lucide-react';
import { isVideo } from '../../library/media-details';
import { AppIcon } from '@/components/AppIcon';
import { Box, Text, chakra, Button, IconButton } from '@chakra-ui/react';
import {
  usePhotoAlbumMenu,
  usePhotoAlbumKeys,
  usePhotoSelection,
} from '@/components/PhotoAlbumActions';
import { CachedPreviewImage } from '@/components/CachedPreviewImage';
import { useState, type KeyboardEvent } from 'react';
import type { AssetSummary, ThumbnailResult } from '../../bindings';
import type { ViewMode } from '../../library/model';
import { previewEdges, previewUrl } from '../../library/previews';
import { photoTransform } from '../../library/photoRotation';
import { TextListRow } from '@/components/TextList';
import { ThumbnailFavorite } from './components/ThumbnailFavorite';
import type { TextColumn } from '../../library/textColumns';
import { thumbnailControlStyles, thumbnailMarkStyles } from './AssetTile.recipe';

type AssetTileProps = {
  asset: AssetSummary;
  columns: readonly TextColumn[];
  mode: ViewMode;
  width: number | undefined;
  imageHeight: number;
  selected: boolean;
  selectionActive: boolean;
  frozen: boolean;
  offline: boolean;
  edge: number;
  fit: 'contain' | 'cover';
  preview: ThumbnailResult | undefined;
  smallerPreview?: ThumbnailResult | undefined;
  onSelect: (id: string, range: boolean) => void;
  onOpen: (id: string, opener: HTMLButtonElement) => void;
  onRetry?: () => void;
  onFavorite?: ((id: string, favorite: boolean) => Promise<void>) | undefined;
  favoriteBusy?: boolean | undefined;
  onNavigate: (event: KeyboardEvent<HTMLElement>) => void;
};

export function AssetTile(props: AssetTileProps) {
  return props.mode === 'list' ? (
    <TextListRow {...props} />
  ) : (
    <ImageTile {...props} mode={props.mode} />
  );
}

function ImageTile({
  asset,
  mode,
  width,
  imageHeight,
  selected,
  selectionActive,
  frozen,
  offline,
  edge,
  fit,
  preview,
  smallerPreview,
  onSelect,
  onOpen,
  onNavigate,
  onRetry,
  onFavorite,
  favoriteBusy = false,
}: Omit<AssetTileProps, 'mode'> & { mode: Exclude<ViewMode, 'list'> }) {
  const contextMenu = usePhotoAlbumMenu(asset);
  const contextKeys = usePhotoAlbumKeys(asset);
  const selection = usePhotoSelection();
  const selecting = selectionActive || Boolean(selection?.active);
  const [failedEdge, setFailedEdge] = useState<number | null>(null);
  const retry = failedEdge === edge ? onRetry : undefined;
  const compactRetry = (width ?? imageHeight) < 150 || imageHeight < 150;
  return (
    <chakra.article
      onContextMenu={contextMenu}
      onKeyDown={contextKeys}
      data-asset-id={asset.id}
      data-date={asset.date}
      data-narrow-controls={(width !== undefined && width < 86) || undefined}
      className={`asset ${selected ? 'is-selected' : ''}`}
      css={{
        position: 'relative',
        borderRadius: '5px',
        minWidth: '0',
        flexShrink: '0',
        '& .photo-favorite': { opacity: asset.favorite ? 1 : 0 },
        '& .asset-check, & .thumbnail-selection': {
          opacity: selecting || selected ? 1 : 0,
          transition: 'none',
        },
        '&:hover .asset-check, &:hover .thumbnail-selection': {
          opacity: 1,
          transition:
            selecting || selected ? 'none' : 'opacity 150ms cubic-bezier(0.16, 1, 0.3, 1)',
        },
        '&:focus-within .asset-check, &:focus-within .thumbnail-selection': {
          opacity: 1,
          transition: 'none',
        },
        _motionReduce: { '& .asset-check, & .thumbnail-selection': { transition: 'none' } },
        '& .favorite-badge': { display: onFavorite ? 'none' : 'grid' },
        '&:hover .photo-favorite, &:focus-within .photo-favorite': { opacity: 1 },
        '&[data-narrow-controls] .photo-favorite': {
          top: 'calc({sizes.control} + {spacing.2})',
          left: '2',
          right: 'auto',
        },
        '&.is-selected': {
          outline: '2px solid {colors.brand.solid}',
          outlineOffset: '-2px',
          background: '{colors.brand.selected}',
        },
        '&.is-active::after': {
          content: '""',
          position: 'absolute',
          insetInline: 0,
          bottom: 0,
          height: '2px',
          bg: 'brand.solid',
          pointerEvents: 'none',
        },
      }}
      style={{ width }}
    >
      <chakra.input
        className="asset-check"
        css={[
          thumbnailControlStyles,
          {
            left: '2',
            'input&': {
              appearance: 'none',
              width: 'control',
              height: 'control',
              border: 0,
              background: 'transparent',
            },
            '&:hover + .thumbnail-selection > span': { background: 'photo.controlHover' },
            '&:disabled + .thumbnail-selection > span': { opacity: 0.55 },
          },
        ]}
        type="checkbox"
        aria-label={`Select ${asset.name}`}
        checked={selected}
        disabled={frozen || selection?.disabled}
        title={
          frozen
            ? 'Individual selection is unavailable during a batch action or an all-results selection.'
            : undefined
        }
        onChange={(event) => {
          if (selection && !selecting) selection.onSelect(asset);
          else onSelect(asset.id, Boolean((event.nativeEvent as MouseEvent).shiftKey));
        }}
        onKeyDown={onNavigate}
      />
      <Box
        as="span"
        className="thumbnail-selection"
        aria-hidden="true"
        css={[thumbnailControlStyles, { left: '2', pointerEvents: 'none' }]}
      >
        <Box as="span" className="thumbnail-control-mark" css={thumbnailMarkStyles}>
          <AppIcon
            icon={selected ? SquareCheck : Square}
            className={selected ? 'selection-tick' : undefined}
          />
        </Box>
      </Box>
      <Button
        unstyled
        type="button"
        className="asset-open"
        css={{
          border: '0',
          background: 'transparent',
          padding: '0',
          color: 'inherit',
          width: '100%',
          textAlign: 'left',
          fontSize: '12px',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
        }}
        aria-label={`${selecting ? 'Select' : 'Open'} ${asset.name}`}
        aria-pressed={selecting ? selected : undefined}
        aria-disabled={selecting && frozen}
        aria-description={isVideo(asset) ? 'Video preview' : undefined}
        onKeyDown={onNavigate}
        onClick={(event) => {
          if (event.shiftKey || selecting) {
            if (!frozen) onSelect(asset.id, event.shiftKey);
          } else onOpen(asset.id, event.currentTarget);
        }}
      >
        <TileImage
          key={`${asset.revision}:${edge}`}
          asset={asset}
          smallerPreview={smallerPreview}
          imageHeight={imageHeight}
          preview={preview}
          edge={edge}
          fit={fit}
          offline={offline}
          compactRetry={compactRetry}
          onFailure={() => setFailedEdge(edge)}
          onRecovery={() => setFailedEdge(null)}
        />
        {mode !== 'gallery' && (
          <Text
            as="span"
            className="asset-name"
            css={{
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
              padding: '10px 4px',
              width: '100%',
              minWidth: '0',
              '& bdi': { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' },
            }}
          >
            <bdi>{asset.name}</bdi>
          </Text>
        )}
      </Button>
      {onFavorite && (
        <ThumbnailFavorite asset={asset} disabled={frozen || favoriteBusy} onSave={onFavorite} />
      )}
      {retry && (
        <IconButton
          type="button"
          className="asset-preview-retry"
          boxSize="control"
          p="0"
          bg="bg.canvas"
          color="brand.solid"
          title={`Retry preview for ${asset.name}`}
          style={{
            top: `calc(${imageHeight}px - var(--control-height) - var(--stillharbour-spacing-2))`,
          }}
          css={{
            position: 'absolute',
            zIndex: '3',
            right: '2',
            _focusVisible: { outlineOffset: '1px' },
          }}
          onClick={retry}
          aria-label={`Retry preview for ${asset.name}`}
        >
          <AppIcon icon={RefreshCw} />
        </IconButton>
      )}
    </chakra.article>
  );
}

export function TileImage({
  asset,
  imageHeight,
  preview,
  smallerPreview,
  edge,
  fit,
  offline,
  compactRetry = false,
  onFailure,
  onRecovery,
}: {
  asset: AssetSummary;
  imageHeight: number;
  preview: ThumbnailResult | undefined;
  smallerPreview?: ThumbnailResult | undefined;
  edge: number;
  fit: 'contain' | 'cover';
  offline: boolean;
  compactRetry?: boolean;
  onFailure?: () => void;
  onRecovery?: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [failedFallbacks, setFailedFallbacks] = useState<ReadonlySet<number>>(new Set());
  const [clearLoaded, setClearLoaded] = useState(false);
  const fallbackEdge = previewEdges([preview, smallerPreview], failedFallbacks).find(
    (size) => size < edge,
  );
  const fallbackReady = fallbackEdge !== undefined;
  const unavailable = imageFailed || preview?.state === 'unavailable';
  const status = imageFailed
    ? 'Cached preview failed to load'
    : (preview?.error ?? asset.previewError ?? 'Preview unavailable');
  return (
    <Text
      as="span"
      className="photo-area"
      css={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        overflow: 'hidden',
        background: '{colors.bg.hover}',
        borderRadius: '4px',
        '& img': { width: '100%', height: '100%', objectFit: 'contain' },
        '&[data-unavailable]::after': {
          content: 'attr(data-unavailable)',
          color: 'fg.secondary',
          fontSize: 'xs',
          padding: '12px',
        },
      }}
      style={{ height: imageHeight }}
    >
      <Text
        as="span"
        className={`photo-layers t-skel ${clearLoaded && !imageFailed ? 'is-revealed' : ''}`}
        data-turns={asset.rotation?.turns}
        css={{
          ...(asset.rotation?.turns && {
            containerType: 'size',
            '& img': photoTransform(asset.rotation.turns),
          }),
          isolation: 'isolate',
          overflow: 'hidden',
          display: 'block',
          width: '100%',
          height: '100%',
          '& .preview-fallback': {
            display: 'flex',
            height: '100%',
            alignItems: 'center',
            justifyContent: 'center',
          },
          position: 'relative',
          '&.is-revealed .t-skel-skeleton': { opacity: '0' },
          '&.is-revealed .t-skel-content': { opacity: '1' },
        }}
      >
        <Text
          as="span"
          className="t-skel-skeleton"
          css={{
            position: 'absolute',
            inset: '0',
            zIndex: '1',
          }}
        >
          {clearLoaded ? null : fallbackReady ? (
            <CachedPreviewImage
              className={fallbackEdge === 32 ? 'photo-tiny-preview' : undefined}
              src={previewUrl(asset, fallbackEdge!)}
              alt=""
              decoding="async"
              style={{ objectFit: fit }}
              onError={() =>
                setFailedFallbacks((previous) => new Set([...previous, fallbackEdge!]))
              }
              title={unavailable ? `Smaller preview · ${status}` : undefined}
            />
          ) : (
            <Text
              as="span"
              className="preview-fallback"
              css={{
                fontSize: 'xs',
                lineHeight: '1.4',
                color: 'fg.secondary',
                textAlign: 'center',
                padding: compactRetry && imageFailed ? '1' : '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                overflowWrap: 'anywhere',
                maxHeight: '100%',
                overflow: 'hidden',
                '& bdi': { fontWeight: '500', lineClamp: 2, maxWidth: '100%' },
              }}
              title={`${asset.name} · ${status}`}
            >
              {imageFailed && compactRetry ? (
                'Preview failed'
              ) : unavailable && smallerPreview?.state !== 'pending' ? (
                <>
                  <bdi title={asset.name}>{asset.name}</bdi>
                  <Text as="span">{status}</Text>
                </>
              ) : (
                'Preparing preview…'
              )}
            </Text>
          )}
        </Text>
        {(preview?.state === 'ready' || clearLoaded) && !imageFailed && (
          <CachedPreviewImage
            className="t-skel-content"
            css={{
              position: 'absolute',
              inset: '0',
              zIndex: '2',
              opacity: '0',
            }}
            src={previewUrl(asset, edge)}
            alt=""
            decoding="async"
            style={{ objectFit: fit }}
            onLoad={() => {
              setClearLoaded(true);
              onRecovery?.();
            }}
            onError={() => {
              setImageFailed(true);
              setClearLoaded(false);
              onFailure?.();
            }}
          />
        )}
      </Text>
      <PhotoBadges asset={asset} offline={offline} unavailable={unavailable} />
    </Text>
  );
}

function PhotoBadges({
  asset,
  offline,
  unavailable,
}: {
  asset: AssetSummary;
  offline: boolean;
  unavailable: boolean;
}) {
  return (
    <>
      {isVideo(asset) && !offline && asset.presence === 'present' && (
        <Box
          as="span"
          className="video-badge"
          position="absolute"
          bottom="2"
          left="2"
          bg="bg.sidebar"
          color="fg"
          p="1"
          borderRadius="sm"
          title="Video"
          display="inline-flex"
          pointerEvents="none"
        >
          <AppIcon icon={Film} size={15} />
        </Box>
      )}
      {(offline || asset.presence !== 'present') && (
        <Text
          as="span"
          className="asset-badge"
          css={{
            position: 'absolute',
            bottom: '8px',
            left: '8px',
            maxWidth: 'calc(100% - 16px)',
            background: '{colors.bg.sidebar}',
            padding: '4px 6px',
            borderRadius: '4px',
            fontSize: 'xs',
          }}
        >
          {offline ? 'Offline original' : asset.presence}
        </Text>
      )}
      {asset.favorite && !unavailable && (
        <Text
          as="span"
          className="favorite-badge"
          css={{
            position: 'absolute',
            right: '8px',
            top: '8px',
            display: 'grid',
            placeItems: 'center',
            padding: '4px',
            color: '{colors.brand.solid}',
            background: '{colors.bg.sidebar}',
            borderRadius: '4px',
          }}
          title="Favorite"
          aria-label="Favorite"
        >
          <AppIcon icon={Heart} size={14} filled />
        </Text>
      )}
    </>
  );
}
