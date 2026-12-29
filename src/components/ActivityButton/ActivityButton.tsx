import { Activity } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Text } from '@chakra-ui/react';
import { useId, type Ref } from 'react';
import { Button } from '@/components/Button';
import type { LibraryStatus } from '../../bindings';
import { activeJobCount } from '../../utils/job-activity';
import { useFaceScanActivity } from '@/components/People';

export function ActivityButton({
  status,
  setupCount = 0,
  current,
  onOpen,
  buttonRef,
}: {
  status: LibraryStatus | null;
  setupCount?: number;
  current: boolean;
  onOpen: () => void;
  buttonRef: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const count = activeJobCount(status, useFaceScanActivity()) + setupCount;
  return (
    <>
      <Button
        type="button"
        ref={buttonRef}
        className="jobs-trigger"
        css={{
          position: 'relative',
          flex: '0 0 auto',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: 'var(--control-height)',
          minHeight: 'var(--control-height)',
          "&[aria-expanded='true']": { background: '{colors.brand.selected}' },
        }}
        aria-label="Activity"
        disabled={!status}
        title={status ? 'Activity' : 'Activity is available after connecting to the library'}
        aria-haspopup="dialog"
        aria-expanded={current}
        aria-describedby={id}
        onClick={onOpen}
      >
        <AppIcon icon={Activity} />
        <Text as="span" className="nav-label">
          Activity
        </Text>
        {count > 0 && (
          <Text
            as="span"
            className="jobs-count"
            css={{
              position: 'absolute',
              top: '-6px',
              right: '-6px',
              minWidth: '18px',
              paddingInline: '4px',
              lineHeight: '18px',
              flexShrink: 0,
              borderRadius: '12px',
              background: '{colors.brand.solid}',
              color: '{colors.brand.contrast}',
              fontSize: 'xs',
              fontWeight: '600',
              textAlign: 'center',
            }}
            aria-hidden="true"
          >
            {count}
          </Text>
        )}
      </Button>
      <Text
        as="span"
        id={id}
        className="screen-reader-status"
        css={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
          clipPath: 'inset(50%)',
        }}
        role="status"
      >
        {status
          ? `${count} unfinished ${count === 1 ? 'task' : 'tasks'}`
          : 'Connecting to activity'}
      </Text>
    </>
  );
}
