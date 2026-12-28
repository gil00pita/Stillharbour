import { Box, Field, NativeSelect } from '@chakra-ui/react';
import { ChevronDown, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { AppIcon } from '@/components/AppIcon';

export function PeopleSelect({
  label,
  value,
  onChange,
  children,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <Field.Root disabled={disabled} gap="1" minW="0" w="full">
      <Field.Label>{label}</Field.Label>
      <NativeSelect.Root position="relative" w="full" minW="0">
        <Box
          position="absolute"
          top="50%"
          left="3"
          transform="translateY(-50%)"
          color="fg.muted"
          display="flex"
          pointerEvents="none"
        >
          <AppIcon icon={Tag} size={16} />
        </Box>
        <NativeSelect.Field
          value={value}
          onChange={(e) => onChange(e.target.value)}
          css={{
            '&&': {
              width: 'full',
              minWidth: 0,
              backgroundImage: 'none',
              textOverflow: 'ellipsis',
              paddingInline: '2.5rem',
              cursor: 'pointer',
              height: 'control',
            },
          }}
        >
          {children}
        </NativeSelect.Field>
        <NativeSelect.Indicator
          display="flex"
          pointerEvents="none"
          position="absolute"
          right="3"
          top="50%"
          transform="translateY(-50%)"
          color="fg.muted"
        >
          <AppIcon icon={ChevronDown} size={15} />
        </NativeSelect.Indicator>
      </NativeSelect.Root>
    </Field.Root>
  );
}
