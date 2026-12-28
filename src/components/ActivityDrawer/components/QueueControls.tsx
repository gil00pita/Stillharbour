import { Flex, IconButton, Text } from '@chakra-ui/react';
import { ArrowDown, ArrowUp, Pause, Play } from 'lucide-react';
import { useState } from 'react';
import type { ActivityAction, ActivityEntry } from '@/bindings';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { errorMessage, library } from '@/ipc';

export function QueueControls({
  entry,
  waiting,
  onRefresh,
}: {
  entry: ActivityEntry;
  waiting: ActivityEntry[];
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paused = entry.state === 'paused';
  const pausing = entry.state === 'pause_requested';
  const index = waiting.findIndex((item) => item.id === entry.id);

  async function change(action: ActivityAction) {
    setBusy(true);
    setError('');
    try {
      const result = await library({ kind: 'activity_control', job_id: entry.id, action });
      if (result.kind !== 'done') throw new Error('Could not update the activity queue.');
      await onRefresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Flex align="center" wrap="wrap" gap="2" mt="3">
        <Text color="fg.muted" fontSize="sm" flex="1" role="status">
          {index >= 0
            ? `Queue position ${index + 1} of ${waiting.length}`
            : pausing
              ? 'Pausing…'
              : 'Running'}
          {!entry.ready &&
            (entry.id.startsWith('thumbnail:')
              ? ' · Needs file scan'
              : ' · Waiting for another inspection')}
        </Text>
        {index >= 0 && waiting.length > 1 && (
          <>
            <IconButton
              aria-label="Move up in queue"
              title="Move up in queue"
              size="sm"
              variant="outline"
              disabled={busy || index === 0}
              onClick={() => void change('move_up')}
            >
              <AppIcon icon={ArrowUp} size={16} />
            </IconButton>
            <IconButton
              aria-label="Move down in queue"
              title="Move down in queue"
              size="sm"
              variant="outline"
              disabled={busy || index === waiting.length - 1}
              onClick={() => void change('move_down')}
            >
              <AppIcon icon={ArrowDown} size={16} />
            </IconButton>
          </>
        )}
        <Button
          type="button"
          variant={paused ? 'solid' : 'outline'}
          disabled={busy || pausing}
          onClick={() => void change(paused ? 'resume' : 'pause')}
        >
          <AppIcon icon={paused ? Play : Pause} size={16} />
          {paused ? 'Resume' : pausing ? 'Pausing…' : 'Pause'}
        </Button>
      </Flex>
      {error && (
        <Text role="alert" color="danger.fg">
          {error}
        </Text>
      )}
    </>
  );
}
