import { AppIcon } from '@/components/AppIcon';
import { X } from 'lucide-react';
import { Heading, HStack, IconButton, chakra } from '@chakra-ui/react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/Button';
import { BrowserControls } from '@/components/BrowserControls';
import { ThumbnailScale } from '@/components/ThumbnailScale';
import type { GalleryDisplay } from '@/components/FilterPanel';
import type { ViewMode } from '../../library/model';

export function DisplayPanel({
  mode,
  display,
  busy,
  onApply,
  onClose,
}: {
  mode: ViewMode;
  display: GalleryDisplay;
  busy: boolean;
  onApply: (mode: ViewMode, display: GalleryDisplay) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draftMode, setMode] = useState(mode);
  const [draftDisplay, setDisplay] = useState(display);
  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element) return;
    const trigger = document.querySelector('[aria-controls="library-display-panel"]');
    function position() {
      if (!element || !trigger) return;
      const rect = trigger.getBoundingClientRect();
      element.style.top = Math.min(rect.bottom + 8, window.innerHeight / 3) + 'px';
      element.style.right =
        Math.max(8, Math.min(innerWidth - rect.right, innerWidth - element.offsetWidth - 8)) + 'px';
    }
    if (!element.open) element.showModal();
    position();
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      element.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    onApply(draftMode, draftDisplay);
    onClose();
  }
  return (
    <chakra.dialog
      ref={dialog}
      id="library-display-panel"
      aria-labelledby="display-panel-title"
      onClick={(event) => {
        if (busy || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      css={{
        position: 'fixed',
        inset: 'auto',
        margin: 0,
        width: 'min(352px, calc(100vw - 16px))',
        height: 'fit-content',
        maxHeight: 'calc(100dvh - 96px)',
        maxWidth: 'none',
        padding: 0,
        borderRadius: 'panel',
        border: '1px solid {colors.border}',
        background: 'bg.panel',
        color: 'fg',
        '&::backdrop': { background: 'transparent' },
      }}
    >
      <chakra.form
        onSubmit={submit}
        display="flex"
        flexDirection="column"
        maxH="inherit"
        minHeight="0"
      >
        <HStack
          as="header"
          justify="space-between"
          gap="3"
          p="4"
          py="2"
          borderBottom="1px solid {colors.border}"
        >
          <Heading as="h2" id="display-panel-title" fontSize="md">
            Display options
          </Heading>
          <IconButton
            variant="ghost"
            size="sm"
            type="button"
            aria-label="Close display options"
            disabled={busy}
            onClick={onClose}
          >
            <AppIcon icon={X} size={16} />
          </IconButton>
        </HStack>
        <chakra.fieldset
          disabled={busy}
          flex="0 1 auto"
          minWidth="0"
          minHeight="0"
          overflowY="auto"
          border="0"
          margin="0"
          p="4"
          css={{
            '& .view-switch': {
              margin: 0,
              gap: '2',
              '& > button': { flex: '1', px: '2', fontSize: 'sm', whiteSpace: 'nowrap' },
            },
            '& .thumbnail-control': { width: 'full', margin: 0 },
          }}
        >
          <BrowserControls
            mode={draftMode}
            size={draftDisplay.size}
            fit={draftDisplay.fit}
            onMode={setMode}
            onSize={(size) => setDisplay((previous) => ({ ...previous, size }))}
            onFit={(fit) => setDisplay((previous) => ({ ...previous, fit }))}
            sizeControl={
              <ThumbnailScale
                size={draftDisplay.size}
                disabled={busy}
                onChange={(size) => setDisplay((previous) => ({ ...previous, size }))}
              />
            }
          />
        </chakra.fieldset>
        <HStack
          as="footer"
          justify="flex-end"
          gap="2"
          p="4"
          py="2"
          borderTop="1px solid {colors.border}"
        >
          <Button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="primary" disabled={busy}>
            Apply display
          </Button>
        </HStack>
      </chakra.form>
    </chakra.dialog>
  );
}
