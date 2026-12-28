import { Box, Field, Flex, Grid, Image, Text, chakra } from '@chakra-ui/react';
import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Tag } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { photoCount, type Group } from '../scan';

export function PagedGallery<T>({
  items,
  render,
  initialIndex = 0,
  portraits = false,
}: {
  items: T[];
  portraits?: boolean;
  initialIndex?: number;
  render: (item: T, index: number) => ReactNode;
}) {
  const grid = useRef<HTMLDivElement>(null);
  function goTo(offset: number) {
    setStart(offset);
    grid.current?.scrollIntoView?.({ block: 'start' });
  }
  const [pageStart, setStart] = useState(Math.floor(initialIndex / 36) * 36);
  const start = Math.min(pageStart, Math.floor(Math.max(0, items.length - 1) / 36) * 36);
  const end = Math.min(start + 36, items.length);
  return (
    <>
      <Grid
        ref={grid}
        alignItems="start"
        templateColumns={
          portraits
            ? 'repeat(auto-fill, minmax(min(10rem, 100%), 1fr))'
            : 'repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr))'
        }
        gap={portraits ? '3' : '4'}
        css={{
          '@container people (max-width: 560px)': {
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(8rem, 100%), 1fr))',
            gap: '3',
          },
        }}
      >
        {items.slice(start, end).map((item, i) => render(item, i + start))}
      </Grid>
      {items.length > 36 && (
        <Flex
          as="nav"
          aria-label="Pagination"
          align="center"
          justify="center"
          wrap="wrap"
          gap="3"
          fontSize="sm"
        >
          <Button disabled={!start} onClick={() => goTo(start - 36)}>
            <AppIcon icon={ChevronLeft} size={15} /> Previous
          </Button>
          <Text>
            {start + 1}–{end} of {items.length}
          </Text>
          <Button disabled={end === items.length} onClick={() => goTo(end)}>
            Next <AppIcon icon={ChevronRight} size={15} />
          </Button>
        </Flex>
      )}
    </>
  );
}

export function GroupPicker({
  items,
  initialIndex = 0,
  onSelect,
  checked,
  onCheck,
  restoring = false,
}: {
  checked?: Set<Group['id']>;
  onCheck?: (group: Group) => void;
  restoring?: boolean;
  items: Group[];
  initialIndex?: number;
  onSelect: (group: Group, index: number) => void;
}) {
  return (
    <PagedGallery
      items={items}
      portraits
      initialIndex={initialIndex}
      render={(group, index) => (
        <Box key={typeof group.id + group.id} position="relative" minW="0">
          <chakra.button
            w="full"
            aria-label={
              restoring ? 'Show ' + (group.name ?? 'Person ' + (Number(group.id) + 1)) : undefined
            }
            type="button"
            display="flex"
            alignItems="center"
            flexDirection="column"
            css={{
              '&&': {
                minWidth: 0,
                background: 'bg.panel',
                padding: '4',
                border: checked?.has(group.id)
                  ? '1px solid {colors.brand.solid}'
                  : '1px solid {colors.border}',
                ...(checked?.has(group.id) && { background: 'brand.selected' }),
                borderRadius: 'panel',
              },
              '&&:hover:enabled': { background: 'bg.hover', borderColor: 'brand.solid' },
            }}
            onClick={() => onSelect(group, index)}
          >
            <Image
              src={group.faces[0]!.portrait}
              alt=""
              mx="auto"
              width="full"
              maxW="8rem"
              objectFit="cover"
              bg="bg.panel"
              aspectRatio="1"
              borderRadius="50%"
            />
            <Flex
              align="center"
              gap="1.5"
              mt="3"
              maxW="full"
              fontSize="sm"
              fontWeight={600}
              title={group.name}
            >
              {group.name ? (
                <>
                  <Box display="flex" color="brand.solid">
                    <AppIcon icon={Tag} size={13} />
                  </Box>
                  <Box as="bdi" truncate>
                    {group.name}
                  </Box>
                </>
              ) : (
                `Person ${Number(group.id) + 1}`
              )}
            </Flex>
            <Text fontSize="xs" color="fg.muted" pt="1">
              {photoCount(group.faces.length)}
            </Text>
            {restoring && (
              <Text color="brand.solid" fontSize="xs">
                Show in People
              </Text>
            )}
          </chakra.button>
          {onCheck && (
            <Field.Root position="absolute" top="1" left="1" w="auto">
              <Field.Label cursor="pointer" p="2" m="0">
                <chakra.input
                  type="checkbox"
                  boxSize="4"
                  cursor="pointer"
                  accentColor="brand.solid"
                  checked={checked?.has(group.id) ?? false}
                  onChange={() => onCheck(group)}
                  aria-label={'Select ' + (group.name ?? 'Person ' + (Number(group.id) + 1))}
                />
              </Field.Label>
            </Field.Root>
          )}
        </Box>
      )}
    />
  );
}
