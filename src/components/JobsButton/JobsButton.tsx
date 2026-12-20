import { BriefcaseBusiness } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Text } from '@chakra-ui/react';
import { useId, type Ref } from 'react';
import { Button } from '@/components/Button';
import type { LibraryStatus } from '../../bindings';
import { activeJobCount } from '../../utils/job-activity';

export function JobsButton({
  status,
  current,
  onOpen,
  buttonRef,
}: {
  status: LibraryStatus | null;
  current: boolean;
  onOpen: () => void;
  buttonRef: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const count = activeJobCount(status);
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
          "&[aria-current='page']": { background: '{colors.brand.selected}' },
        }}
        aria-label="Jobs"
        disabled={!status}
        title={status ? 'Jobs' : 'Jobs are available after connecting to the library'}
        aria-current={current ? 'page' : undefined}
        aria-describedby={id}
        onClick={onOpen}
      >
        <AppIcon icon={BriefcaseBusiness} />
        <Text as="span" className="nav-label">
          Jobs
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
              padding: '1px 4px',
              borderRadius: '12px',
              background: '{colors.brand.solid}',
              color: '{colors.brand.contrast}',
              fontSize: '10px',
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
        {status ? `${count} running ${count === 1 ? 'job' : 'jobs'}` : 'Connecting to jobs'}
      </Text>
    </>
  );
}
