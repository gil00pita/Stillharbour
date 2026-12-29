import { createContext, useContext } from 'react';
import { photoCount, type Progress } from './scan';

export type FaceScanActivity = {
  startedAt: string;
  scope: string;
  offset: number;
  progress: Progress | null;
} & (
  | { state: 'requesting' | 'queued' | 'running'; cancel: () => void }
  | { state: 'completed' | 'batch' | 'cancelled' }
  | { state: 'failed'; error: string }
);

// Publish only the latest task, never face crops, matches or review drafts.
// Keep updates local to subscribers while the rest of the workspace stays mounted.
export const FaceScanContext = createContext<FaceScanActivity | null>(null);
export const ReportFaceScanContext = createContext<(job: FaceScanActivity | null) => void>(
  () => {},
);

export function useFaceScanActivity() {
  return useContext(FaceScanContext);
}

export function useReportFaceScan() {
  return useContext(ReportFaceScanContext);
}

function engineLabel(backend: Progress['backend']) {
  return backend === 'webgl' ? ' · WebGL' : backend === 'cpu' ? ' · CPU' : '';
}

export function scanCounts({ scanned, skipped, backend }: Progress) {
  return `${photoCount(scanned)} scanned · ${skipped} skipped${engineLabel(backend)}`;
}

export function faceScanProgress(progress: Progress | null, offset: number) {
  if (progress?.preparing) {
    const { current, total } = progress.preparing;
    return {
      value: undefined,
      description: `Preparing saved faces · Photo ${current.toLocaleString()} of ${total.toLocaleString()}${engineLabel(progress.backend)}`,
    };
  }
  const checked = progress ? offset + progress.checked : 0;
  const value =
    progress && progress.total > 0
      ? Math.min(99, Math.floor((100 * checked) / progress.total))
      : undefined;
  const description = progress
    ? `${checked.toLocaleString()} of ${progress.total.toLocaleString()} library items checked · ${scanCounts(progress)}`
    : 'Loading the local face matcher…';
  return { value, description };
}
