import { LayoutGrid } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Field, Flex } from '@chakra-ui/react';
import { Input } from '@/components/Input';
import type { GalleryDisplay } from '@/components/FilterPanel';

const sizes = ['compact', 'comfortable', 'large'] as const;

export function ThumbnailScale({
  size,
  onChange,
  disabled = false,
}: {
  size: GalleryDisplay['size'];
  onChange: (size: GalleryDisplay['size']) => void;
  disabled?: boolean;
}) {
  return (
    <Field.Root
      width="full"
      disabled={disabled}
      display="grid"
      gridTemplateColumns="1fr auto"
      gap="1"
    >
      <Field.Label>Thumbnail size</Field.Label>
      <Flex gridColumn="1 / -1" align="center" gap="2" width="full" color="fg.muted">
        <AppIcon icon={LayoutGrid} size={14} />
        <Input
          type="range"
          aria-label="Thumbnail scale"
          aria-valuetext={size}
          disabled={disabled}
          min={0}
          max={2}
          step={1}
          value={sizes.indexOf(size)}
          onChange={(event) => onChange(sizes[Number(event.target.value)] ?? 'comfortable')}
          css={{
            width: 'full',
            minWidth: 0,
            height: 'control',
            margin: 0,
            padding: 0,
            accentColor: 'brand.solid',
            background: 'transparent',
            border: 0,
          }}
        />
      </Flex>
      <Field.HelperText gridColumn="2" gridRow="1" textStyle="xs" color="fg.muted">
        {size.charAt(0).toUpperCase() + size.slice(1)}
      </Field.HelperText>
    </Field.Root>
  );
}
