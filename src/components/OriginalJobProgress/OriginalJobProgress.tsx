import { Text } from '@chakra-ui/react';
import { JobCard } from '@/components/JobCard';
import type { ReactNode } from 'react';
import type { OriginalOperationJob } from '../../bindings';

export function OriginalJobProgress({
  job,
  collapsible = false,
  children,
}: {
  job: OriginalOperationJob;
  collapsible?: boolean;
  children?: ReactNode;
}) {
  const running = job.state === 'queued' || job.state === 'running';
  const completed = job.state === 'completed_verified';
  return (
    <JobCard
      kind="organization"
      running={job.state === 'running'}
      collapsible={collapsible}
      label={`${job.kind === 'undo' ? 'Undo' : 'Rename'} organization job`}
      title={`${job.kind === 'undo' ? 'Undo organization' : 'Rename files'} · Generated fixture`}
      summary={
        <>
          <Text>
            {job.state === 'needs_recovery'
              ? 'Needs recovery review'
              : completed
                ? 'Completed and verified'
                : job.state === 'queued'
                  ? 'Queued'
                  : 'Running'}
          </Text>
          {running ? (
            job.state !== 'queued' && <progress aria-label="Organization job in progress" />
          ) : (
            <progress aria-label="Organization job outcome" max={1} value={completed ? 1 : 0} />
          )}
          <Text>
            {job.verifiedMoves} / {job.totalMoves} verified moves
          </Text>
        </>
      }
    >
      <Text
        className="help"
        css={{ fontSize: '13px', color: '{colors.fg.muted}', lineHeight: '20px', margin: '8px 0' }}
      >
        {job.message}
      </Text>
      {children}
    </JobCard>
  );
}
