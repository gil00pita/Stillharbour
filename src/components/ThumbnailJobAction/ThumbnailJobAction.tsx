import { ChevronDown } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Box, Menu, Portal, Text } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { useRef, useState } from 'react';
import type { LibraryStatus } from '../../bindings';
import { errorMessage, library } from '../../ipc';

export function ThumbnailJobAction({
  status,
  onRefresh,
  disabled,
}: {
  status: LibraryStatus | null;
  onRefresh: () => Promise<void>;
  disabled: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const roots = status?.roots ?? [];
  async function generate(rootId: string) {
    if (
      disabled ||
      inFlight.current ||
      !roots.some((root) => root.id === rootId && root.availability === 'online')
    )
      return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await library({ kind: 'generate_thumbnails', root_id: rootId });
      try {
        await onRefresh();
      } catch (failure) {
        setError(
          `Thumbnail generation requested. Could not refresh progress: ${errorMessage(failure)}`,
        );
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return (
    <Box className="thumbnail-job-action" maxW="full">
      <Menu.Root positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <Button
            type="button"
            disabled={disabled || pending || roots.length === 0}
            loading={pending}
            title={
              roots.length
                ? 'Choose a library to generate thumbnails; originals stay read-only.'
                : 'Add a library to generate thumbnails.'
            }
          >
            Generate Thumbnails
            <AppIcon icon={ChevronDown} size={16} />
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content
              aria-label="Choose thumbnail library"
              bg="bg.panel"
              color="fg"
              borderWidth="1px"
              borderColor="border.control"
              borderRadius="control"
              p="1"
              shadow="lg"
              minW="56"
              maxH="64"
              overflowY="auto"
              maxW="calc(100vw - 32px)"
            >
              {roots.map((root) => (
                <Menu.Item
                  key={root.id}
                  value={root.id}
                  px="3"
                  py="2"
                  _highlighted={{ bg: 'bg.hover' }}
                  disabled={pending || root.availability !== 'online'}
                  onSelect={() => void generate(root.id)}
                >
                  <Text as="span" overflowWrap="anywhere">
                    {root.label}
                    {root.availability !== 'online' ? ' (offline)' : ''}
                  </Text>
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      {error && (
        <Text role="alert" color="fg.error" fontSize="sm" mt="2" maxW="sm" overflowWrap="anywhere">
          {error}
        </Text>
      )}
    </Box>
  );
}
