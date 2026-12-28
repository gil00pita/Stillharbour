import { useState, type ReactNode } from 'react';
import {
  FaceScanContext,
  ReportFaceScanContext,
  type FaceScanActivity,
} from '../face-scan-activity';

export function FaceScanActivityProvider({ children }: { children: ReactNode }) {
  const [job, report] = useState<FaceScanActivity | null>(null);
  return (
    <ReportFaceScanContext.Provider value={report}>
      <FaceScanContext.Provider value={job}>{children}</FaceScanContext.Provider>
    </ReportFaceScanContext.Provider>
  );
}
