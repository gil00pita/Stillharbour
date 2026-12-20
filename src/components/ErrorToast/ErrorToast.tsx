import { X } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { IconButton, Portal, Stack, Toast, Toaster, createToaster } from '@chakra-ui/react';
import { useEffect, useState } from 'react';

type Props = {
  error: string | null;
  onDismiss: () => void;
  workspaceInset?: string;
};

/** Chakra's toaster composition, scoped to this application session. */
export function ErrorToast({ error, onDismiss, workspaceInset = '0' }: Props) {
  const [toaster] = useState(() =>
    createToaster({ placement: 'bottom', max: 1, duration: Infinity, offsets: '16px' }),
  );
  useEffect(() => {
    if (!error) return;
    const id = toaster.create({
      id: 'application-error',
      type: 'error',
      title: 'Request failed',
      description: error,
      duration: Infinity,
      removeDelay: 0,
      closable: true,
    });
    return () => toaster.remove(id);
  }, [error, toaster]);
  function dismiss() {
    toaster.remove('application-error');
    onDismiss();
  }

  return (
    <Portal>
      <Toaster marginInlineStart={workspaceInset} toaster={toaster} aria-live="off">
        {(toast) => (
          <Toast.Root
            css={{ '@media (max-height: 620px)': { padding: '3', gap: '2' } }}
            role="alert"
            aria-live="assertive"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                dismiss();
              }
            }}
          >
            <Toast.Indicator />
            <Stack gap="2" minWidth="0" align="start">
              <Toast.Title>{toast.title}</Toast.Title>
              <Toast.Description tabIndex={0}>{toast.description}</Toast.Description>
            </Stack>
            <Toast.CloseTrigger asChild>
              <IconButton aria-label="Dismiss error" onClick={dismiss} variant="outline">
                <AppIcon icon={X} />
              </IconButton>
            </Toast.CloseTrigger>
          </Toast.Root>
        )}
      </Toaster>
    </Portal>
  );
}
