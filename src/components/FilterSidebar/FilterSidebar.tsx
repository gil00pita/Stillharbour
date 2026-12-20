import { Heading, Text, chakra } from '@chakra-ui/react';
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/Button';

export function FilterSidebar({
  id,
  children,
  onApply,
  onReset,
  onClose,
  busy = false,
  applyDisabled = false,
  validationMessage,
}: {
  id: string;
  children: ReactNode;
  onApply: () => void;
  onReset: () => void;
  onClose: () => void;
  busy?: boolean;
  applyDisabled?: boolean;
  validationMessage?: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && !applyDisabled && event.currentTarget.reportValidity()) {
      onApply();
      onClose();
    }
  }
  return (
    <chakra.dialog
      ref={dialog}
      id={id}
      className="filter-panel"
      css={{
        position: 'fixed',
        inset: '0 0 0 auto',
        margin: '0',
        width: 'min(380px, 92vw)',
        height: '100vh',
        maxHeight: 'none',
        maxWidth: 'none',
        padding: '0',
        border: '0',
        borderLeft: '1px solid {colors.border}',
        background: '{colors.bg.panel}',
        color: 'inherit',
        '&::backdrop': { background: '#0005' },
        '& > form': { display: 'flex', flexDirection: 'column', height: '100%', minHeight: '0' },
        '& .panel-query-fields': {
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: '16px',
        },
        '& .form-grid': { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px' },
        '& label': { minWidth: '0', maxWidth: '100%' },
        '& select': { minWidth: '0', maxWidth: '100%' },
        '& input': { minWidth: '0', maxWidth: '100%' },
        '& .root-status': { flexWrap: 'wrap' },
        '& .folder-strip': { flexWrap: 'wrap' },
        '& .availability-note': { marginTop: '10px' },
      }}
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy) onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <chakra.form onSubmit={submit} aria-busy={busy}>
        <chakra.header
          className="filter-panel-header"
          css={{
            background: '{colors.bg.toolbar}',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid {colors.border}',
            '& h2': { margin: '0', fontSize: '18px', letterSpacing: '0' },
          }}
        >
          <Heading as="h2" unstyled id={`${id}-title`}>
            Filters
          </Heading>
          <Button type="button" disabled={busy} onClick={onClose} aria-label="Close filters">
            Close
          </Button>
        </chakra.header>
        <chakra.fieldset
          className="filter-panel-body"
          css={{
            flex: '1',
            minHeight: '0',
            overflowY: 'auto',
            padding: '16px 20px',
            '& section': { padding: '16px 0', borderBottom: '1px solid {colors.border}' },
            '& h3': { fontSize: '13px', margin: '0 0 12px' },
            minWidth: '0',
            border: '0',
            margin: '0',
          }}
          disabled={busy}
        >
          {children}
        </chakra.fieldset>
        {validationMessage && (
          <Text role="alert" color="fg.error" fontSize="sm" px="5" py="2" m="0" flexShrink="0">
            {validationMessage}
          </Text>
        )}
        <chakra.footer
          className="filter-panel-actions"
          css={{
            background: '{colors.bg.toolbar}',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '16px 20px',
            borderTop: '1px solid {colors.border}',
            '& .primary': { marginTop: '0' },
          }}
        >
          <Button type="button" disabled={busy} onClick={onReset}>
            Reset filters
          </Button>
          <Button type="submit" className="primary" disabled={applyDisabled || busy}>
            Apply filters
          </Button>
        </chakra.footer>
      </chakra.form>
    </chakra.dialog>
  );
}
