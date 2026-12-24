import {
  Box,
  Dialog,
  Field,
  Flex,
  IconButton,
  Portal,
  Stack,
  Text,
  useMediaQuery,
} from '@chakra-ui/react';
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  Link2,
  Server,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DirectorySelection } from '../../bindings';
import { errorMessage, openImportLink, pickDirectory } from '../../ipc';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';

const sources = {
  folder: { label: 'Folder', icon: Folder, detail: 'On this computer or an external drive' },
  device: { label: 'Camera or device', icon: Camera, detail: 'Memory card, USB drive or phone' },
  server: { label: 'Server or NAS', icon: Server, detail: 'A mounted share or a local copy' },
  link: {
    label: 'Web URL',
    icon: Link2,
    detail: 'Download in your browser, then choose the folder',
  },
} as const;
type Source = keyof typeof sources;

export function PhotoImport({
  disabled,
  onSelected,
}: {
  disabled: boolean;
  onSelected: (selection: DirectorySelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  const [compact] = useMediaQuery(['(max-width: 900px)'], { ssr: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<Source | null>(null);
  const buttons = useRef<Partial<Record<Source, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (open && source) heading.current?.focus();
    else if (open && previous.current) buttons.current[previous.current]?.focus();
    previous.current = source;
  }, [open, source]);

  function reset() {
    setSource(null);
    setError('');
    setUrl('');
    setOpened(false);
  }
  async function choose() {
    if (busy || disabled) return;
    setBusy(true);
    setError('');
    try {
      const selection = await pickDirectory();
      if (selection) {
        setOpen(false);
        reset();
        onSelected(selection);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function reviewLink() {
    if (busy || disabled) return;
    setBusy(true);
    setError('');
    setOpened(false);
    try {
      if (await openImportLink(url.trim())) {
        setUrl('');
        setOpened(true);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog.Root
      open={open}
      lazyMount
      unmountOnExit
      placement="center"
      onOpenChange={({ open }) => {
        if (!busy) {
          reset();
          setOpen(open);
        }
      }}
    >
      <Dialog.Trigger asChild>
        {compact ? (
          <IconButton
            type="button"
            disabled={disabled}
            aria-label="Import"
            title="Import photos and videos"
            width="control"
            height="control"
          >
            <AppIcon icon={Download} />
          </IconButton>
        ) : (
          <Button
            type="button"
            disabled={disabled}
            aria-label="Import"
            title="Import photos and videos"
          >
            <AppIcon icon={Download} />
            <Text as="span">Import</Text>
          </Button>
        )}
      </Dialog.Trigger>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            bg="bg"
            color="fg"
            border="1px solid {colors.border.control}"
            borderRadius="panel"
            maxW="lg"
            w="calc(100vw - 2rem)"
            maxH="calc(100dvh - 2rem)"
            overflowY="auto"
            p="6"
            gap="4"
          >
            <Dialog.Header p="0">
              <Flex align="center" gap="2">
                {source && (
                  <IconButton aria-label="All import sources" disabled={busy} onClick={reset}>
                    <AppIcon icon={ArrowLeft} />
                  </IconButton>
                )}
                <Dialog.Title ref={heading} tabIndex={-1} fontSize="lg">
                  {source ? sources[source].label : 'Import photos and videos'}
                </Dialog.Title>
              </Flex>
            </Dialog.Header>
            <Dialog.Body p="0">
              <Stack gap="3">
                <Dialog.Description color="fg.muted" fontSize="sm" m="0">
                  Add a folder as a read-only library. Files stay where they are. Review the scan
                  before adding it to Photos.
                </Dialog.Description>
                {!source &&
                  (Object.keys(sources) as Source[]).map((key) => {
                    const { label, icon, detail } = sources[key];
                    return (
                      <Button
                        key={key}
                        ref={(node) => {
                          buttons.current[key] = node;
                        }}
                        type="button"
                        disabled={busy || disabled}
                        aria-label={label}
                        justifyContent="start"
                        gap="3"
                        h="auto"
                        py="3"
                        textAlign="start"
                        whiteSpace="normal"
                        onClick={() => {
                          setError('');
                          if (key === 'folder') void choose();
                          else setSource(key);
                        }}
                      >
                        <AppIcon icon={icon} />
                        <Box as="span" flex="1">
                          {label}
                          <Text as="span" display="block" color="fg.muted" fontWeight="normal">
                            {detail}
                          </Text>
                        </Box>
                        <AppIcon icon={ChevronRight} />
                      </Button>
                    );
                  })}
                {source === 'server' && (
                  <Text m="0">
                    Connect the share in Finder or File Explorer. If the folder can’t be verified,
                    copy it to a separate local folder first. Windows requires local NTFS storage.
                  </Text>
                )}
                {source === 'device' && (
                  <Text m="0">
                    Choose a mounted photo folder such as DCIM. For a phone or unsupported card, use
                    your computer’s photo importer to save a local copy first. Keep the originals on
                    the device.
                  </Text>
                )}
                {source === 'link' && (
                  <>
                    <Text m="0">
                      Save the photos in a new folder outside your libraries. Extract any downloaded
                      archives there. Use your browser for downloads and sign-in.
                    </Text>
                    <Field.Root>
                      <Field.Label>HTTPS link</Field.Label>
                      <Input
                        type="url"
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={2048}
                        placeholder="https://"
                        value={url}
                        disabled={busy}
                        onChange={(event) => {
                          setUrl(event.target.value);
                          setOpened(false);
                          setError('');
                        }}
                      />
                    </Field.Root>
                    <Button
                      type="button"
                      disabled={disabled || busy || !url.trim()}
                      onClick={() => void reviewLink()}
                    >
                      <AppIcon icon={ExternalLink} /> Review and open in browser
                    </Button>
                    {opened && (
                      <Text role="status" m="0">
                        Link sent to your browser. Choose the folder when your download finishes.
                      </Text>
                    )}
                  </>
                )}
                {source && (
                  <Button
                    type="button"
                    className="primary"
                    disabled={disabled || busy}
                    onClick={() => void choose()}
                  >
                    {source === 'link' ? 'Choose downloaded folder' : 'Choose source folder'}
                  </Button>
                )}
                {error && (
                  <Text m="0" color="danger.fg" role="alert">
                    {error}
                  </Text>
                )}
              </Stack>
            </Dialog.Body>
            <Dialog.Footer p="0">
              <Dialog.ActionTrigger asChild>
                <Button type="button" disabled={busy}>
                  Cancel
                </Button>
              </Dialog.ActionTrigger>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
