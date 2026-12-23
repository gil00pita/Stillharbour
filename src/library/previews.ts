import { useEffect, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  THUMBNAIL_POLICY,
  RENDITION_EDGES,
  type AssetSummary,
  type ThumbnailKey,
  type ThumbnailResult,
} from '../bindings';
import { errorMessage, libraryData, nextThumbnailGeneration } from '../ipc';

export function previewKey(key: ThumbnailKey): string {
  return `${key.assetId}:${key.revision}:${key.edge}`;
}
export function previewUrl(asset: Pick<AssetSummary, 'id' | 'revision'>, edge: number): string {
  return `${convertFileSrc('', 'thumbnail')}${asset.id}/${asset.revision}/${edge}/${THUMBNAIL_POLICY}`;
}

export function previewEdges(
  results: readonly (ThumbnailResult | undefined)[],
  failed: ReadonlySet<number> = new Set(),
) {
  const candidates = new Set<number>();
  for (const item of results) {
    if (item?.state === 'ready') candidates.add(item.edge);
    if (item?.fallbackEdge !== undefined) candidates.add(item.fallbackEdge);
  }
  return [...candidates]
    .filter((edge) => !failed.has(edge) && RENDITION_EDGES.some((allowed) => allowed === edge))
    .sort((a, b) => b - a);
}

export function usePreviews(
  keys: ThumbnailKey[],
  onError: (error: unknown) => void,
  enabled = true,
  cacheOnlyAbove?: number,
) {
  const [results, setResults] = useState<Record<string, ThumbnailResult>>({});
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const serialized = JSON.stringify(keys.slice(0, 480));
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const generation = nextThumbnailGeneration();
    const visible: ThumbnailKey[] = JSON.parse(serialized) as ThumbnailKey[];
    const observed: Record<string, ThumbnailResult> = {};
    async function load(requested: ThumbnailKey[]) {
      try {
        const groups =
          cacheOnlyAbove === undefined
            ? [{ items: requested, cached: false }]
            : [
                { items: requested.filter((key) => key.edge <= cacheOnlyAbove), cached: false },
                { items: requested.filter((key) => key.edge > cacheOnlyAbove), cached: true },
              ];
        const chunks = groups.flatMap(({ items, cached }) =>
          Array.from({ length: Math.ceil(items.length / 64) }, (_, index) => ({
            keys: items.slice(index * 64, (index + 1) * 64),
            cached,
          })),
        );
        if (!chunks.length) chunks.push({ keys: [], cached: false });
        let remaining = chunks.length;
        await Promise.all(
          chunks.map(async ({ keys, cached }) => {
            const response = await libraryData(
              { kind: 'thumbnails', keys, generation, ...(cached ? { cache_only: true } : {}) },
              'thumbnails',
            );
            if (!active) return;
            for (const item of response) observed[previewKey(item)] = item;
            const ready = { ...observed };
            if (--remaining === 0) {
              setResults(ready);
              return;
            }
            // Show each batch immediately. Keep overlapping tiles visible while
            // the rest of this viewport is still being checked.
            setResults((previous) => {
              const next = { ...ready };
              for (const key of visible) {
                const id = previewKey(key);
                if (previous[id]) next[id] ??= previous[id];
              }
              return next;
            });
          }),
        );
        if (!active) return;
        setFailure(null);
        // Reuse completed results for this viewport. Polling those keys again
        // would refresh the cache index on every tick for every visible photo.
        const pending = requested.filter((item) => observed[previewKey(item)]?.state === 'pending');
        if (pending.length) timer = setTimeout(() => void load(pending), 200);
      } catch (error) {
        if (active) {
          setFailure({ key: serialized, message: errorMessage(error) });
          onError(error);
        }
      }
    }
    void load(visible);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [serialized, onError, enabled, attempt, cacheOnlyAbove]);
  return {
    results,
    attempt,
    error: failure?.key === serialized ? failure.message : null,
    retry: () => {
      setResults({});
      setFailure(null);
      setAttempt((value) => value + 1);
    },
  };
}
