import { useEffect, useEffectEvent, useState } from 'react';
import type { AssetDetail, AssetSummary } from '../bindings';
import { errorMessage, libraryData } from '../ipc';

// The inspector and the on-photo labels share one catalog read. A face link
// always has a matching tag, so untagged photos need no read until Info opens.
export function useViewerDetail(
  asset: AssetSummary,
  catalogRevision: string,
  enabled: boolean,
  onError: (error: unknown) => void,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    detail?: AssetDetail;
    error?: string;
  } | null>(null);
  const reportError = useEffectEvent(onError);
  const { id, revision, rotation } = asset;
  const version = rotation?.version ?? 0;
  const key = JSON.stringify([id, revision, version, catalogRevision, attempt]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    libraryData({ kind: 'detail', asset_id: id }, 'detail')
      .then((detail) => {
        if (!active) return;
        if (detail.asset.id !== id) throw new Error('The photo details belong to another photo.');
        setResult({ key, detail });
      })
      .catch((error) => {
        if (!active) return;
        // A failed refresh must not discard an in-progress edit in Info.
        setResult((previous) => {
          const prior = previous?.detail;
          const keep = prior?.asset.id === id && prior.asset.revision === revision;
          return { key, error: errorMessage(error), ...(keep && { detail: prior }) };
        });
        reportError(error);
      });
    return () => {
      active = false;
    };
  }, [enabled, id, key, revision]);

  // Keep the editor mounted during a catalog refresh, but never display a
  // previous response's positions over a new photo or a new orientation.
  const detail = result?.detail?.asset.id === id ? result.detail : null;
  const current = enabled && result?.key === key;
  const faces =
    current &&
    !result.error &&
    detail?.asset.revision === revision &&
    (detail.asset.rotation?.version ?? 0) === version &&
    (detail.asset.rotation?.turns ?? 0) === (rotation?.turns ?? 0)
      ? detail.namedFaces
      : undefined;
  return {
    detail,
    faces,
    loadError: current ? result.error : undefined,
    retry: () => setAttempt((value) => value + 1),
  };
}
