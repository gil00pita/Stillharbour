import { useEffect, useEffectEvent, useState } from 'react';
import { exactDuplicateOptions } from '@/inspection/duplicate-defaults';
import { libraryData } from '@/ipc';
import { activeScanJob } from '@/utils/job-activity';
import type { useFoundation } from './use-foundation';

export function useSetupQueue(app: ReturnType<typeof useFoundation>) {
  const { status, pending, takeService, refresh, showError } = app;
  const [faceActive, setFaceActive] = useState(false);
  const ready = Boolean(
    status?.roots.some((root) => root.fileCount > 0) &&
    status.roots.every((root) => root.availability === 'online') &&
    !status.jobs.some((job) => job.kind !== 'thumbnails' && activeScanJob(job)),
  );
  const duplicatesReady =
    ready &&
    pending.includes('duplicates') &&
    !status?.inspectionJobs?.some((job) =>
      ['queued', 'running', 'cancel_requested'].includes(job.state),
    );

  const startDuplicates = useEffectEvent(async () => {
    if (!status || !takeService('duplicates')) return;
    try {
      await libraryData(
        {
          kind: 'inspection_start',
          input: {
            rootIds: status.roots.map((root) => root.id),
            scope: 'indexed_media_companions',
            task: { kind: 'duplicates', options: exactDuplicateOptions },
          },
        },
        'inspection_job',
      );
      await refresh();
    } catch (cause) {
      showError(cause);
    }
  });
  useEffect(() => {
    if (duplicatesReady) void startDuplicates();
  }, [duplicatesReady]);

  return {
    faceActive,
    setFaceActive,
    faceReady: ready && pending.includes('faces'),
    count: pending.length + Number(faceActive),
  };
}
