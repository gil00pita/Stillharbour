import { STILL_EXTENSIONS, type AssetSummary } from '../../bindings';
import { libraryData, currentThumbnailGeneration, errorMessage } from '../../ipc';
import { defaultQuery } from '../../library/model';
import type { Matches } from './face-groups';

export type Face = Pick<AssetSummary, 'id' | 'name' | 'revision' | 'rotation' | 'tags'> & {
  portrait: string;
  match: number;
};
export type Group = { id: number | string; faces: Face[]; name?: string };
export type Progress = {
  checked: number;
  total: number;
  scanned: number;
  skipped: number;
  omitted: number;
  issue: string;
};
export type Results = { next: string | null; progress: Progress };
export type PersonEdit = { faces: Face[]; previous?: string; name: string | null };

// Numeric IDs belong to the matcher. Saved groups use exact tag labels,
// so a later detection can never inherit a previously confirmed name.
export function addFaces(groups: Group[], faces: Face[]): Group[] {
  if (!faces.length) return groups;
  const next = groups.slice();
  for (const face of faces) {
    const id = face.match;
    const index = next.findIndex((group) => group.id === id);
    if (index < 0) next.push({ id, faces: [face] });
    else {
      const group = next[index]!;
      if (!group.faces.some((item) => item.id === face.id)) {
        next[index] = { ...group, faces: [...group.faces, face] };
      }
    }
  }
  return next;
}

export function applyEdit(groups: Group[], { faces, previous, name }: PersonEdit) {
  const selected = new Set(faces);
  const photos = new Set(faces.map((face) => face.id));
  function updateTags(face: Face) {
    if (!photos.has(face.id)) return face;
    const tags = face.tags.filter((tag) => tag !== previous);
    if (name && !tags.includes(name)) tags.push(name);
    return { ...face, tags };
  }
  const remaining = groups.map((group) => ({
    ...group,
    faces: group.faces.filter((face) => !selected.has(face)).map(updateTags),
  }));
  const updated = faces.map(updateTags);
  if (!name) return addFaces(remaining, updated).filter((group) => group.faces.length);
  const destination = remaining.find((group) => group.name === name);
  if (destination) destination.faces.push(...updated);
  else {
    // Keep the new card in place and put unconfirmed matches at the end.
    const first = groups.findIndex((group) => group.faces.some((face) => selected.has(face)));
    const [source] = remaining.splice(first, 1, { id: name, name, faces: updated });
    if (source) remaining.push(source);
  }
  return remaining.filter((group) => group.faces.length);
}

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

async function preview(asset: AssetSummary, signal: AbortSignal) {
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

export async function scanPeople(
  rootId: string | null,
  cursor: string | null,
  signal: AbortSignal,
  update: (progress: Progress, faces: Face[]) => void,
): Promise<Results> {
  const progress: Progress = {
    checked: 0,
    total: 0,
    scanned: 0,
    skipped: 0,
    omitted: 0,
    issue: '',
  };

  const worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' });
  async function scanPhoto(asset: AssetSummary): Promise<Face[]> {
    if (!STILL_EXTENSIONS.includes(asset.extension.toLowerCase())) return [];
    if (asset.detectedFormat && !STILL_EXTENSIONS.includes(asset.detectedFormat.toLowerCase())) {
      progress.skipped++;
      progress.issue ||= 'Some files have a different or unknown format.';
      return [];
    }

    let png: string;
    try {
      if (asset.presence !== 'present') throw new Error('Some photos are unavailable.');
      png = await preview(asset, signal);
    } catch (error) {
      signal.throwIfAborted();
      progress.skipped++;
      progress.issue ||= errorMessage(error);
      return [];
    }
    signal.throwIfAborted();
    const matches = await analyze(worker, png, signal);
    if (matches === 'ready') throw new Error('Unexpected response from the face matcher.');
    progress.scanned++;
    progress.omitted += matches.omitted;
    const { id, name, revision, rotation, tags } = asset;
    return matches.faces.map(({ group, portrait }) => ({
      id,
      name,
      revision,
      tags,
      portrait,
      match: group,
      ...(rotation && { rotation }),
    }));
  }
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
      update({ ...progress }, []);
      for (const asset of page.assets) {
        signal.throwIfAborted();
        const found = await scanPhoto(asset);
        count += found.length;
        progress.checked++;
        update({ ...progress }, found);
      }
      cursor = page.nextCursor;
      // Leave room for one complete page of 32 photos with up to 16 faces each.
    } while (cursor && count <= 5000 - 32 * 16);
    return { next: cursor, progress };
  } finally {
    worker.terminate();
  }
}
