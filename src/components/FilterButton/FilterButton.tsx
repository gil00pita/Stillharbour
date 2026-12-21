import { SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { IconButton, Text } from '@chakra-ui/react';

export function FilterButton({
  icon = SlidersHorizontal,
  panelId,
  activeCount,
  open,
  disabled = false,
  onClick,
}: {
  icon?: LucideIcon | undefined;
  panelId: string;
  activeCount: number;
  open: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const label = activeCount ? `Filter (${activeCount} active)` : 'Filter';
  return (
    <IconButton
      type="button"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        onClick();
      }}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={panelId}
      position="relative"
      width="control"
      height="control"
    >
      <AppIcon icon={icon} />
      {activeCount > 0 && (
        <Text
          as="span"
          className="filter-count"
          aria-hidden="true"
          position="absolute"
          top="-2px"
          right="-2px"
          minWidth="16px"
          height="16px"
          px="1"
          display="grid"
          placeItems="center"
          bg="brand.solid"
          color="brand.contrast"
          borderRadius="999px"
          fontSize="xs"
          lineHeight="1"
          pointerEvents="none"
        >
          {activeCount}
        </Text>
      )}
    </IconButton>
  );
}
