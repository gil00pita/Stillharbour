import { Box, Field, Flex, RadioGroup, Text } from '@chakra-ui/react';
import { Folder, Folders } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import type { LibraryRoot } from '../../../bindings';

function FolderLabel({ root }: { root?: LibraryRoot }) {
  const offline = root?.availability === 'offline';
  return (
    <Flex as="span" align="center" gap="3" flex="1" minW="0">
      <Box as="span" display="flex" color="brand.solid">
        <AppIcon icon={root ? Folder : Folders} size={18} />
      </Box>
      <Text as="span" flex="1" minW="0" truncate title={root?.label} fontWeight={500}>
        <bdi>{root?.label ?? 'All library folders'}</bdi>
        {offline && ' · Offline'}
      </Text>
      {root && (
        <Text as="span" color="fg.muted" fontSize="sm" fontVariantNumeric="tabular-nums">
          {root.fileCount.toLocaleString()} {root.fileCount === 1 ? 'item' : 'items'}
        </Text>
      )}
    </Flex>
  );
}

export function ScanScope({
  roots,
  value,
  onChange,
}: {
  roots: LibraryRoot[];
  value: string;
  onChange: (value: string) => void;
}) {
  // One folder already covers the entire library. Don't ask for a redundant choice.
  if (roots.length === 1 && (!value || value === roots[0]!.id)) {
    return (
      <Flex bg="bg.panel" borderWidth="1px" borderColor="border" borderRadius="control" p="4">
        <FolderLabel root={roots[0]!} />
      </Flex>
    );
  }
  return (
    <Field.Root>
      <RadioGroup.Root
        w="full"
        value={value}
        onValueChange={({ value }) => {
          if (value !== null) onChange(value);
        }}
      >
        <RadioGroup.Label fontSize="sm" fontWeight={600}>
          Scan photos in
        </RadioGroup.Label>
        <Box
          mt="2"
          maxH="14rem"
          overflowY="auto"
          borderWidth="1px"
          borderColor="border"
          borderRadius="control"
          bg="bg.panel"
        >
          {[undefined, ...roots].map((root) => (
            <RadioGroup.Item
              key={root?.id ?? ''}
              value={root?.id ?? ''}
              display="flex"
              flexDirection="row"
              color="fg"
              fontSize="sm"
              lineHeight="control"
              alignItems="center"
              gap="3"
              py="3"
              px="4"
              cursor="pointer"
              _notLast={{ borderBottom: '1px solid', borderColor: 'border' }}
              _checked={{ bg: 'brand.selected' }}
              _hover={{ bg: 'bg.hover' }}
              css={{
                '&:has(:focus-visible)': {
                  outline: '2px solid {colors.brand.focusRing}',
                  outlineOffset: '-2px',
                },
              }}
            >
              <RadioGroup.ItemHiddenInput />
              <RadioGroup.ItemText flex="1" minW="0">
                <FolderLabel {...(root && { root })} />
              </RadioGroup.ItemText>
              <RadioGroup.ItemControl
                boxSize="1.125rem"
                flexShrink="0"
                border="1px solid"
                borderColor="border.control"
                borderRadius="full"
                _checked={{
                  borderColor: 'brand.solid',
                  bg: 'brand.solid',
                  boxShadow: 'inset 0 0 0 3px {colors.brand.selected}',
                }}
              />
            </RadioGroup.Item>
          ))}
        </Box>
      </RadioGroup.Root>
    </Field.Root>
  );
}
