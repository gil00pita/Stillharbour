import { Dialog, Heading, Portal, Text, chakra } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { focusRing } from '../../theme/focus-ring';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MaintenancePreview, MaintenanceResult, MaintenanceTarget } from '../../bindings';
import { errorMessage, libraryData } from '../../ipc';
import { folderDisplayPath } from '../../utils/folder-display-path';

export function LibraryMaintenance({
  target,
  onClose,
  onComplete,
}: {
  target: MaintenanceTarget;
  onClose: () => void;
  onComplete: (result: MaintenanceResult) => Promise<void>;
}) {
  const [preview, setPreview] = useState<MaintenancePreview | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let active = true;
    heading.current?.focus();
    libraryData({ kind: 'prepare_maintenance', target }, 'maintenance_preview')
      .then((value) => {
        if (active) {
          if (
            value.target.kind !== target.kind ||
            (target.kind === 'library' &&
              (value.target.kind !== 'library' ||
                value.target.root_id !== target.root_id ||
                !value.rootLabel?.trim() ||
                !value.rootDisplayPath?.trim())) ||
            !value.id.trim() ||
            !/^\d{1,20}$/.test(value.cacheBytes)
          ) {
            throw new Error(
              'The review could not verify the selected scope. Review again before continuing.',
            );
          }
          setPreview(value);
          setError(null);
        }
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) {
          setBusy(false);
        }
      });
    return () => {
      active = false;
    };
  }, [target, attempt]);
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!preview || busy) return;
    heading.current?.focus();
    setBusy(true);
    setError(null);
    try {
      const result = await libraryData(
        { kind: 'apply_maintenance', plan_id: preview.id },
        'maintenance_done',
      );
      setCompleted(true);
      setPreview(null);
      await onComplete(result);
    } catch (error) {
      setError(errorMessage(error));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  const removing = target.kind === 'library';
  const title = completed
    ? 'Completed'
    : removing
      ? 'Remove this library?'
      : 'Clear preview cache?';
  return (
    <Dialog.Root
      open
      initialFocusEl={() => heading.current}
      restoreFocus={false}
      closeOnInteractOutside={false}
      closeOnEscape={false}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content className="maintenance-review" overflow="hidden">
            <chakra.form
              display="flex"
              flexDirection="column"
              minH="0"
              aria-label="Review library maintenance"
              onSubmit={(event) => void confirm(event)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !busy) {
                  event.preventDefault();
                  onClose();
                }
              }}
            >
              <Dialog.Header flexShrink="0">
                <Dialog.Title asChild>
                  <Heading as="h2" unstyled tabIndex={-1} ref={heading} _focusVisible={focusRing}>
                    {title}
                  </Heading>
                </Dialog.Title>
              </Dialog.Header>
              <Dialog.Body
                minH="0"
                overflowY="auto"
                fontSize="sm"
                lineHeight="tall"
                overflowWrap="anywhere"
                display="flex"
                flexDirection="column"
                gap="3"
                css={{ '& p': { margin: 0 }, '& > *': { flexShrink: 0 } }}
              >
                {error && (
                  <Text
                    role="alert"
                    className="error"
                    bg="danger.bg"
                    color="danger.fg"
                    p="3"
                    borderRadius="control"
                  >
                    {completed
                      ? 'The action completed, but refreshing Settings failed. Reopen Settings to refresh.'
                      : error}
                  </Text>
                )}
                {completed ? (
                  <Text role="status">
                    {removing
                      ? 'Library removed. Original photos and sidecars are unchanged.'
                      : 'Indexed preview cache cleared. Libraries and catalog notes are unchanged.'}
                  </Text>
                ) : (
                  <>
                    {preview && (
                      <div>
                        <Text fontWeight="semibold">
                          <bdi>{preview.rootLabel ?? 'All libraries'}</bdi>
                        </Text>
                        {preview.rootDisplayPath && (
                          <Text className="path" color="fg.muted" whiteSpace="pre-wrap">
                            <bdi>{folderDisplayPath(preview.rootDisplayPath)}</bdi>
                          </Text>
                        )}
                        <Text color="fg.secondary" fontVariantNumeric="tabular-nums">
                          {removing && (
                            <>{preview.assetCount.toLocaleString()} catalog records · </>
                          )}
                          {preview.cachedPreviews.toLocaleString()} cached previews ·{' '}
                          {BigInt(preview.cacheBytes).toLocaleString()} bytes
                        </Text>
                      </div>
                    )}
                    <Text>
                      {removing
                        ? 'Removing this library clears its indexed records, catalog favorites, ratings, tags and scan history. Adding it again won’t restore these notes. Library change history, including previous paths, stays in this catalog.'
                        : 'This clears cached previews for every library. Library settings and catalog notes stay unchanged. Previews regenerate when you view photos. Reconnect offline originals to regenerate their previews.'}
                    </Text>
                    <Text fontWeight="medium">
                      Original photos and sidecars stay unchanged. Only indexed previews are
                      cleared.
                    </Text>
                    {busy ? (
                      <Text role="status" color="fg.muted">
                        {preview
                          ? removing
                            ? 'Removing library and clearing previews…'
                            : 'Clearing cached previews…'
                          : removing
                            ? 'Stopping this library’s jobs and preparing removal…'
                            : 'Checking cached previews…'}
                      </Text>
                    ) : (
                      removing &&
                      preview && (
                        <Text color="fg.muted">
                          Jobs for this library have stopped. Canceling removal does not restart
                          them.
                        </Text>
                      )
                    )}
                  </>
                )}
              </Dialog.Body>
              <Dialog.Footer flexShrink="0" pt="2" flexWrap="wrap">
                <Button type="button" disabled={busy} onClick={onClose}>
                  {completed ? 'Done' : 'Cancel'}
                </Button>
                {!completed && !preview && !busy && (
                  <Button
                    type="button"
                    onClick={() => {
                      setBusy(true);
                      setError(null);
                      setAttempt((value) => value + 1);
                    }}
                  >
                    Review again
                  </Button>
                )}
                {!completed && (
                  <Button
                    type="submit"
                    className={removing ? 'destructive' : ''}
                    variant="solid"
                    maxW="full"
                    whiteSpace="normal"
                    disabled={busy || !preview}
                  >
                    {busy
                      ? removing
                        ? preview
                          ? 'Removing…'
                          : 'Stopping jobs…'
                        : 'Please wait…'
                      : removing
                        ? 'Remove library and its previews'
                        : 'Clear all cached previews'}
                  </Button>
                )}
              </Dialog.Footer>
            </chakra.form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
