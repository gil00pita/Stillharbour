import { Field, Heading, HStack, Stack, Text, chakra } from '@chakra-ui/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { activeScanJob } from '@/utils/job-activity';
import type { LibraryStatus } from '@/bindings';
import { errorMessage, resetAppData } from '@/ipc';

export function DangerZone({
  catalogId,
  status,
  disabled,
}: {
  catalogId: string | null;
  status: LibraryStatus | null;
  disabled: boolean;
}) {
  const [review, setReview] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const reviewPanel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (review !== null) reviewPanel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [review]);
  const active =
    status?.backupActive ||
    status?.folderSyncActive ||
    Boolean(status?.activityQueue?.length) ||
    status?.jobs.some(activeScanJob);
  const unavailable = disabled || busy || !status || !catalogId || active;
  const changed = review !== null && review !== status?.revision;
  function cancel() {
    setReview(null);
    setConfirmation('');
    setError('');
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  async function clear() {
    if (!catalogId || review === null || confirmation !== 'RESET' || unavailable || changed) return;
    setBusy(true);
    setError('');
    try {
      if (await resetAppData(catalogId, review, confirmation)) {
        setDone(true);
      } else cancel();
    } catch (cause) {
      setError(errorMessage(cause));
      setConfirmation('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <chakra.section
      aria-labelledby="danger-zone-title"
      borderTop="1px solid {colors.border}"
      mt="8"
      pt="8"
      css={{ '& p, & h2, & h3': { margin: 0 } }}
    >
      <Heading as="h2" id="danger-zone-title" fontSize="md" fontWeight="semibold" color="danger.fg">
        Danger zone
      </Heading>
      <Stack gap="3" mt="3" borderRadius="panel" bg="danger.bg" p="5" align="start">
        <Heading as="h3" size="sm">
          Clear all app data
        </Heading>
        <Text textStyle="sm">
          Clear the local catalog, edits, albums, people, activity, saved backup profiles,
          schedules, indexed previews and settings. Shared links and browser sessions will end.
          You’ll lose any unsaved guest uploads. Stillharbour will quit and show setup the next time
          you open it.
        </Text>
        <Text textStyle="sm">
          Your photos, sidecars, backup repositories, OS credentials and retained recovery copies
          stay in place.
        </Text>
        {active && (
          <Text role="status" textStyle="sm">
            Finish or cancel queued and running jobs in Activity first.
          </Text>
        )}
        {done ? (
          <Text role="status">App data cleared. Stillharbour is closing.</Text>
        ) : review === null ? (
          <Button
            ref={trigger}
            type="button"
            colorPalette="red"
            variant="outline"
            disabled={unavailable}
            onClick={() => status && setReview(status.revision)}
          >
            Review reset
          </Button>
        ) : (
          <Stack ref={reviewPanel} scrollMarginBlock="5" width="full" gap="3">
            <Text fontWeight="medium" textStyle="sm">
              This cannot be undone. Save your backup recovery information and export any catalog
              edits you want to keep first.
            </Text>
            <Field.Root maxW="sm">
              <Field.Label>Type RESET to confirm</Field.Label>
              <Input
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={confirmation}
                disabled={busy || changed}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && !busy) cancel();
                }}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </Field.Root>
            {changed && (
              <Text role="alert">The catalog changed. Cancel and review the reset again.</Text>
            )}
            {error && (
              <Text role="alert" overflowWrap="anywhere">
                {error}
              </Text>
            )}
            <HStack gap="2" flexWrap="wrap">
              <Button type="button" disabled={busy} onClick={cancel}>
                Cancel
              </Button>
              <Button
                type="button"
                colorPalette="red"
                variant="solid"
                loading={busy}
                disabled={unavailable || changed || confirmation !== 'RESET'}
                onClick={() => void clear()}
              >
                Clear all app data
              </Button>
            </HStack>
          </Stack>
        )}
      </Stack>
    </chakra.section>
  );
}
