import type { AssetSummary } from '../bindings';
import { currentThumbnailGeneration, libraryData } from '../ipc';

export async function facePreview(
  asset: Pick<AssetSummary, 'id' | 'revision' | 'rotation'>,
  signal: AbortSignal,
) {
  const key = { assetId: asset.id, revision: asset.revision, edge: 512 };
  for (let attempt = 0; attempt < 60; attempt++) {
    signal.throwIfAborted();
    // Share the current viewport queue without superseding its visible thumbnails.
    const generation = currentThumbnailGeneration();
    let result;
    try {
      [result] = await libraryData({ kind: 'thumbnails', keys: [key], generation }, 'thumbnails');
    } catch (cause) {
      if (
        generation !== currentThumbnailGeneration() &&
        typeof cause === 'object' &&
        cause !== null &&
        'code' in cause &&
        cause.code === 'BUSY'
      ) {
        continue;
      }
      throw cause;
    }
    signal.throwIfAborted();
    if (result?.state === 'ready') {
      return libraryData(
        {
          kind: 'viewer_action',
          key,
          rotation_version: asset.rotation?.version ?? 0,
          action: 'preview_png',
        },
        'viewer_png',
      );
    }
    if (result?.state !== 'pending') throw new Error(result?.error || 'Preview unavailable.');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('A preview took too long to load.');
}
