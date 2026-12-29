import { Box, Button, Heading, HStack, IconButton, Menu, Portal, Text } from '@chakra-ui/react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Printer,
  ScanFace,
  Trash2,
  Monitor,
  Lock,
  FileText,
  Image,
  Maximize2,
  Minimize2,
  Share2,
  Link,
  X,
  Pencil,
} from 'lucide-react';
import type { RefObject } from 'react';
import { viewerBar } from '@/components/ViewerControls';
import { AppIcon } from '@/components/AppIcon';
import type { useViewerActions, useViewerFullscreen } from '../use-viewer-actions';

export function ViewerHeader({
  onShare,
  name,
  video,
  status,
  closeButton,
  onClose,
  fullscreen,
  actions,
  edge,
  openWithMenu,
  optionsMenu,
  faceNames,
}: {
  name: string;
  faceNames: { visible: boolean; toggle: () => void } | null;
  onShare: () => void;
  video: boolean;
  status: string | null;
  closeButton: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  fullscreen: ReturnType<typeof useViewerFullscreen>;
  actions: ReturnType<typeof useViewerActions>;
  edge: number | undefined;
  openWithMenu: Pick<Menu.RootProps, 'open' | 'onOpenChange'>;
  optionsMenu: Pick<Menu.RootProps, 'open' | 'onOpenChange'>;
}) {
  const fullLabel = fullscreen.active ? 'Exit full screen' : 'Full screen';
  const disabled = !edge || !!actions.pending;
  const mac = /Mac/.test(navigator.platform);
  const openLabel = mac ? 'Open in Preview' : 'Choose another app…';
  return (
    <HStack
      as="header"
      className="viewer-toolbar"
      gap="1"
      flexShrink="0"
      minH="48px"
      ps="4"
      pe="2"
      css={viewerBar}
    >
      <Box
        flex="1"
        minW="0"
        css={{
          display: 'flex',
          alignItems: 'center',
          gap: '2',
          '@container viewer (max-width: 720px)': { display: 'block' },
        }}
      >
        <Heading
          as="h2"
          unstyled
          flex="1"
          minW="0"
          truncate
          fontSize="xs"
          fontWeight="500"
          m="0"
          title={name}
        >
          <bdi>{name}</bdi>
          {video && ' · Video'}
        </Heading>
        {status && (
          <Text
            role="status"
            fontSize="xs"
            color="fg.secondary"
            truncate
            maxW="60%"
            m="0"
            title={status}
            css={{ '@container viewer (max-width: 720px)': { maxWidth: '100%' } }}
          >
            {status}
          </Text>
        )}
      </Box>
      {!video && (
        <IconButton
          unstyled
          type="button"
          aria-label="Share photo"
          title="Share photo"
          disabled={!!actions.pending}
          onClick={onShare}
        >
          <AppIcon icon={Share2} />
        </IconButton>
      )}
      {!video && (
        <IconButton
          unstyled
          type="button"
          aria-label={fullLabel}
          title={fullLabel}
          aria-disabled={fullscreen.pending}
          onClick={(event) => {
            // Keep Escape inside the viewer while the native window changes state.
            event.currentTarget.focus({ preventScroll: true });
            void fullscreen.toggle();
          }}
        >
          <AppIcon icon={fullscreen.active ? Minimize2 : Maximize2} />
        </IconButton>
      )}
      <Menu.Root positioning={{ placement: 'bottom-end' }} {...openWithMenu}>
        <Menu.Trigger asChild>
          <Button unstyled type="button" className="viewer-dropdown" fontSize="sm" gap="2" px="3">
            Open with <AppIcon icon={ChevronDown} size={14} />
          </Button>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content aria-label="Open with" width="64">
              {video ? (
                <Menu.Item
                  value="vlc"
                  disabled={!!actions.pending}
                  onClick={() => void actions.run('open_vlc')}
                >
                  <AppIcon icon={Monitor} /> VLC
                </Menu.Item>
              ) : (
                <>
                  <Text px="2" py="1.5" fontSize="xs" color="fg.secondary">
                    {edge
                      ? `Temporary PNG preview up to ${edge} px. Use Save As to keep changes.`
                      : 'Waiting for a cached preview.'}
                  </Text>
                  <Menu.Item
                    value="default"
                    disabled={disabled}
                    onClick={() => void actions.run('open_default')}
                  >
                    Default app
                  </Menu.Item>
                  <Menu.Item
                    value="choose"
                    disabled={disabled}
                    onClick={() => void actions.run('open_with')}
                  >
                    {openLabel}
                  </Menu.Item>
                </>
              )}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <Menu.Root positioning={{ placement: 'bottom-end' }} {...optionsMenu}>
        <Menu.Trigger asChild>
          <IconButton unstyled type="button" aria-label="More options" title="More options">
            <AppIcon icon={Ellipsis} size={20} />
          </IconButton>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content aria-label="More options" width="64">
              {!video && (
                <>
                  {faceNames && (
                    <Menu.Item value="face-names" onClick={faceNames.toggle}>
                      <AppIcon icon={ScanFace} />
                      {faceNames.visible ? 'Hide face names' : 'Show face names'}
                    </Menu.Item>
                  )}
                  <Menu.Item
                    value="print"
                    disabled={disabled}
                    onClick={() => void actions.run('print')}
                  >
                    <AppIcon icon={Printer} />
                    Print
                  </Menu.Item>
                  <Menu.Item value="share-link" disabled={!!actions.pending} onClick={onShare}>
                    <AppIcon icon={Link} />
                    Share link
                  </Menu.Item>
                  <Menu.Item
                    value="share"
                    aria-label="Share image file"
                    disabled={disabled || !actions.canShare}
                    onClick={() => void actions.run('share')}
                  >
                    <AppIcon icon={Share2} />
                    Share image file
                    {!actions.canShare && (
                      <Text as="span" fontSize="xs">
                        Unavailable on this device
                      </Text>
                    )}
                  </Menu.Item>
                  <Menu.Item
                    value="edit"
                    disabled={disabled}
                    onClick={() => void actions.run('open_with')}
                  >
                    <AppIcon icon={Pencil} />
                    Edit Image
                  </Menu.Item>
                </>
              )}
              <Menu.Item
                value="delete"
                disabled
                aria-label="Delete"
                title="Deleting originals is disabled in this build."
              >
                <AppIcon icon={Trash2} />
                Delete{' '}
                <Text as="span" fontSize="xs">
                  Original protected
                </Text>
              </Menu.Item>
              {!video && (
                <Menu.Root positioning={{ placement: 'left-start' }}>
                  <Menu.TriggerItem>
                    <AppIcon icon={Image} />
                    Set as… <AppIcon icon={ChevronRight} />
                  </Menu.TriggerItem>
                  <Portal>
                    <Menu.Positioner>
                      <Menu.Content aria-label="Set as" minW="12rem">
                        <Menu.Item
                          value="background"
                          disabled={disabled}
                          onClick={() => void actions.run('set_background')}
                        >
                          <AppIcon icon={Monitor} />
                          Background
                        </Menu.Item>
                        <Menu.Item
                          value="lock"
                          aria-label="Lock screen"
                          disabled={disabled || mac}
                          onClick={() => void actions.run('set_lock_screen')}
                        >
                          <AppIcon icon={Lock} />
                          Lock screen{mac && ' (Windows only)'}
                        </Menu.Item>
                      </Menu.Content>
                    </Menu.Positioner>
                  </Portal>
                </Menu.Root>
              )}
              <Menu.Separator />
              <Menu.Item
                value="name"
                disabled={!!actions.pending || !actions.canCopy}
                onClick={() => void actions.run('copy_name')}
              >
                <AppIcon icon={FileText} />
                Copy file name
              </Menu.Item>
              <Menu.Item
                value="path"
                disabled={!!actions.pending || !actions.canCopy || !actions.hasPath}
                onClick={() => void actions.run('copy_path')}
              >
                <AppIcon icon={Copy} />
                Copy file path
              </Menu.Item>
              {!video && (
                <Text px="2" py="1.5" my="0" fontSize="xs" color="fg.secondary">
                  {edge
                    ? `Image actions use a PNG preview up to ${edge} px. Save edits as a new file.`
                    : 'Image actions need a cached preview.'}
                </Text>
              )}
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
      <IconButton
        unstyled
        type="button"
        className="viewer-back"
        ref={closeButton}
        onClick={onClose}
        aria-label={video ? 'Close video player' : 'Close photo viewer'}
        title="Back to gallery"
      >
        <AppIcon icon={X} size={20} />
      </IconButton>
    </HStack>
  );
}
