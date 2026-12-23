import { STILL_EXTENSIONS, type AssetSummary } from '../../bindings';
import { libraryData, nextThumbnailGeneration, errorMessage } from '../../ipc';
import { defaultQuery } from '../../library/model';
import type { Matches } from './face-groups';

export type Face = Pick<AssetSummary, 'id' | 'name' | 'revision' | 'rotation'> & {
  portrait: string;
};
export type Group = { id: number; faces: Face[]; name?: string };
export type Progress = {
  checked: number;
  total: number;
  scanned: number;
  skipped: number;
  omitted: number;
  issue: string;
};
export type Results = { groups: Group[]; next: string | null; progress: Progress };

export function photoCount(n: number) {
  return `${n.toLocaleString()} ${n === 1 ? 'photo' : 'photos'}`;
}

function analyze(worker: Worker, png: string | null, signal: AbortSignal) {
  return new Promise<Matches | 'ready'>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.onmessage = null;
      worker.onerror = null;
    };
    function cancel() {
      finish();
      reject(signal.reason);
    }
    function fail() {
      finish();
      reject(new Error('The local face matcher could not process the scan. Try scanning again.'));
    }
    const timer = setTimeout(fail, 60000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<Matches | 'ready' | 'failed'>) => {
      if (data === 'failed') return fail();
      finish();
      resolve(data);
    };
    worker.postMessage(png);
  });
}

async function preview(asset: AssetSummary, generation: string, signal: AbortSignal) {
  const key = { assetId: asset.id, revision: asset.revision, edge: 512 };
  for (let attempt = 0; attempt < 60; attempt++) {
    signal.throwIfAborted();
    const [result] = await libraryData(
      { kind: 'thumbnails', keys: [key], generation },
      'thumbnails',
    );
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

export async function scanPeople(
  rootId: string | null,
  cursor: string | null,
  signal: AbortSignal,
  update: (progress: Progress) => void,
): Promise<Results> {
  const progress: Progress = {
    checked: 0,
    total: 0,
    scanned: 0,
    skipped: 0,
    omitted: 0,
    issue: '',
  };
  const groups: Group[] = [];
  const generation = nextThumbnailGeneration();
  const worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' });
  try {
    await analyze(worker, null, signal);
    let count = 0;
    do {
      signal.throwIfAborted();
      const page = await libraryData(
        { kind: 'query', query: { ...defaultQuery, sort: 'added', rootId }, cursor, limit: 32 },
        'page',
      );
      progress.total = page.total;
      for (const asset of page.assets) {
        signal.throwIfAborted();
        progress.checked++;
        if (!STILL_EXTENSIONS.includes(asset.extension.toLowerCase())) continue;
        if (
          asset.detectedFormat &&
          !STILL_EXTENSIONS.includes(asset.detectedFormat.toLowerCase())
        ) {
          progress.skipped++;
          progress.issue ||= 'Some files have a different or unknown format.';
          continue;
        }
        update({ ...progress });
        let png: string;
        try {
          if (asset.presence !== 'present') throw new Error('Some photos are unavailable.');
          png = await preview(asset, generation, signal);
        } catch (error) {
          signal.throwIfAborted();
          progress.skipped++;
          progress.issue ||= errorMessage(error);
          continue;
        }
        signal.throwIfAborted();
        const matches = await analyze(worker, png, signal);
        if (matches === 'ready') throw new Error('Unexpected response from the face matcher.');
        progress.scanned++;
        progress.omitted += matches.omitted;
        for (const { group, portrait } of matches.faces) {
          const result = (groups[group] ??= { id: group, faces: [] });
          const { id, name, revision, rotation } = asset;
          result.faces.push({ id, name, revision, portrait, ...(rotation && { rotation }) });
          count++;
        }
      }
      cursor = page.nextCursor;
      // Leave room for one complete page of 32 photos with up to 16 faces each.
    } while (cursor && count <= 5000 - 32 * 16);
    groups.sort((a, b) => b.faces.length - a.faces.length);
    return { groups, next: cursor, progress };
  } finally {
    worker.terminate();
  }
}
