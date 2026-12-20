import { Heart } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Box, IconButton, Text } from '@chakra-ui/react';
import { useState } from 'react';
import type { AssetSummary } from '../../../bindings';
import { thumbnailControlStyles, thumbnailMarkStyles } from '../AssetTile.recipe';

export function ThumbnailFavorite({
  asset,
  disabled,
  onSave,
}: {
  asset: AssetSummary;
  disabled: boolean;
  onSave: (id: string, favorite: boolean) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <IconButton
        unstyled
        className="photo-favorite"
        aria-label={`${asset.favorite ? 'Unfavorite' : 'Favorite'} ${asset.name}`}
        aria-pressed={asset.favorite}
        disabled={saving || disabled}
        title={error ?? (asset.favorite ? 'Remove favorite' : 'Add favorite')}
        css={[
          thumbnailControlStyles,
          {
            right: '2',
            _hover: { '& > span': { background: 'photo.controlHover' } },
            _disabled: { '& > span': { opacity: 0.55 } },
          },
        ]}
        transition="opacity 150ms cubic-bezier(0.16, 1, 0.3, 1)"
        _motionReduce={{ transition: 'none' }}
        onClick={() => {
          setSaving(true);
          setError(null);
          void onSave(asset.id, !asset.favorite)
            .catch(() => setError('Favorite couldn’t be saved. Try again.'))
            .finally(() => setSaving(false));
        }}
      >
        <Box as="span" className="thumbnail-control-mark" css={thumbnailMarkStyles}>
          <AppIcon icon={Heart} filled={asset.favorite} />
        </Box>
      </IconButton>
      {error && (
        <Text
          role="alert"
          fontSize="xs"
          position="absolute"
          bottom="0"
          insetInline="0"
          margin="0"
          padding="2"
          maxHeight="full"
          overflowY="auto"
          bg="bg.elevated"
          color="fg"
        >
          {error}
        </Text>
      )}
    </>
  );
}
