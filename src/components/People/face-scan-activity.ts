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

export function faceScanProgress(progress: Progress | null, offset: number) {
  const checked = progress ? offset + progress.checked : 0;
  const value =
    progress && progress.total > 0
      ? Math.min(99, Math.floor((100 * checked) / progress.total))
      : undefined;
  const description = progress
    ? `${checked.toLocaleString()} of ${progress.total.toLocaleString()} library items checked · ${photoCount(progress.scanned)} scanned · ${progress.skipped} skipped`
    : 'Loading the local face matcher…';
  return { value, description };
}
