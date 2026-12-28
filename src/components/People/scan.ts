import {
  STILL_EXTENSIONS,
  type AssetSummary,
  type NamedFace,
  type PeopleCheckpoint,
  type PeopleDetection,
} from '../../bindings';
import { library, libraryData, errorMessage } from '../../ipc';
import { facePreview } from '../../library/face-preview';
import { defaultQuery } from '../../library/model';
import { savedPositions, type Matches } from './face-groups';

export type Face = Pick<AssetSummary, 'id' | 'name' | 'revision' | 'rotation' | 'tags'> & {
  portrait: string;
  region: Matches['faces'][number]['region'];
  match: number;
  savedName?: string;
  linkedNames: string[];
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
export type PersonEdit = {
  merging?: boolean;
  faces: Face[];
  previous?: string;
  name: string | null;
};

// Numeric IDs belong to the matcher. Saved groups use exact tag labels,
// so a later detection can never inherit a previously confirmed name.
export function addFaces(groups: Group[], faces: Face[]): Group[] {
  if (!faces.length) return groups;
  const next = groups.slice();
  for (const face of faces) {
    const id = face.savedName ?? face.match;
    const index = next.findIndex((group) => group.id === id);
    if (index < 0)
      next.push({ id, faces: [face], ...(face.savedName && { name: face.savedName }) });
    else {
      const group = next[index]!;
      if (!group.faces.some((item) => item.id === face.id)) {
        next[index] = { ...group, faces: [...group.faces, face] };
      }
    }
  }
  return next;
}

export function applyEdit(groups: Group[], { faces, previous, name, merging }: PersonEdit) {
  const selected = new Set(faces);
  const photos = new Map(faces.map((face) => [face.id, merging ? face.savedName : previous]));
  function updateTags(face: Face) {
    if (!photos.has(face.id)) return face;
    const old = photos.get(face.id);
    const tags = face.tags.filter((tag) => tag !== old);
    if (name && !tags.includes(name)) tags.push(name);
    const linkedNames = face.linkedNames.filter((tag) => tag !== old);
    if (name && !linkedNames.includes(name)) linkedNames.push(name);
    const updated = { ...face, tags, linkedNames };
    if (selected.has(face)) {
      if (name) updated.savedName = name;
      else delete updated.savedName;
    }
    return updated;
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

// One native ticket survives polling, pause and reordering. Only the owner
// releases it. Cancelling before the first turn must also drop the reservation.
function waitForPoll(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve) => {
    function wake() {
      clearTimeout(timer);
      signal.removeEventListener('abort', wake);
      resolve();
    }
    const timer = setTimeout(wake, 500);
    signal.addEventListener('abort', wake, { once: true });
  });
}

async function pollTurn(signal: AbortSignal, id: string) {
  for (;;) {
    await waitForPoll(signal);
    signal.throwIfAborted();
    const response = await library({ kind: 'poll_people_scan', id });
    if (response.kind === 'people_scan_slot' && response.data === id) return id;
    if (response.kind !== 'people_scan_waiting' || response.data !== id)
      throw new Error('The face scan is no longer in the queue.');
  }
}

export async function waitForScanSlot(signal: AbortSignal, queued: () => void) {
  for (;;) {
    signal.throwIfAborted();
    const response = await library({ kind: 'begin_people_scan' });
    if (response.kind === 'people_scan_waiting') {
      try {
        queued();
        return await pollTurn(signal, response.data);
      } catch (error) {
        await releaseScanSlot(response.data);
        throw error;
      }
    }
    if (response.kind !== 'people_scan_slot') throw new Error('Could not start the face scan.');
    // Return even a late grant so the caller can release it after cancellation.
    if (response.data) return response.data;
    queued();
    await waitForPoll(signal);
  }
}

export async function releaseScanSlot(id: string) {
  const response = await library({ kind: 'end_people_scan', id });
  if (response.kind !== 'done') throw new Error('Could not release the face scan slot.');
}

export async function checkpointScan(checkpoint: PeopleCheckpoint | null) {
  const response = await library({ kind: 'save_people_scan', checkpoint });
  if (checkpoint && response.kind === 'people_scan_waiting') return response.data;
  if (response.kind !== 'done') throw new Error('Could not checkpoint the face scan.');
  return null;
}

function analyze(
  worker: Worker,
  png: string | null | number,
  signal: AbortSignal,
  restore?: PeopleDetection[],
) {
  signal.throwIfAborted();
  return new Promise<Matches | 'ready'>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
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
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }: MessageEvent<Matches | 'ready' | 'failed'>) => {
      if (data === 'failed') return fail();
      finish();
      resolve(data);
    };
    worker.postMessage(restore ? { png, restore } : png);
  });
}

export async function scanPeople(
  rootId: string | null,
  cursor: string | null,
  signal: AbortSignal,
  update: (progress: Progress, faces: Face[]) => void,
  offset: number,
  resume: PeopleCheckpoint | null,
): Promise<Results> {
  const progress: Progress = {
    checked: resume?.checked ?? 0,
    total: resume?.total ?? 0,
    scanned: resume?.scanned ?? 0,
    skipped: resume?.skipped ?? 0,
    omitted: resume?.omitted ?? 0,
    issue: '',
  };

  const worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' });
  const reserved =
    resume?.detections.reduce((max, face) => Math.max(max, face.group + 1), 0) ?? null;
  async function scanPhoto(
    asset: AssetSummary,
    restore?: PeopleDetection[],
    saved: NamedFace[] = [],
  ): Promise<Face[]> {
    if (!STILL_EXTENSIONS.includes(asset.extension.toLowerCase())) return [];
    if (asset.detectedFormat && !STILL_EXTENSIONS.includes(asset.detectedFormat.toLowerCase())) {
      progress.skipped++;
      progress.issue ||= 'Some files have a different or unknown format.';
      return [];
    }

    let png: string;
    try {
      if (asset.presence !== 'present') throw new Error('Some photos are unavailable.');
      png = await facePreview(asset, signal);
    } catch (error) {
      signal.throwIfAborted();
      progress.skipped++;
      progress.issue ||= errorMessage(error);
      return [];
    }
    signal.throwIfAborted();
    const matches = await analyze(worker, png, signal, restore);
    if (matches === 'ready') throw new Error('Unexpected response from the face matcher.');
    if (!restore) progress.scanned++;
    progress.omitted += matches.omitted;
    if (!restore && asset.tags.length && matches.faces.length) {
      const detail = await libraryData({ kind: 'detail', asset_id: asset.id }, 'detail');
      signal.throwIfAborted();
      if (
        detail.asset.id !== asset.id ||
        detail.asset.revision !== asset.revision ||
        (detail.asset.rotation?.version ?? 0) !== (asset.rotation?.version ?? 0)
      ) {
        progress.omitted += matches.faces.length;
        progress.issue ||= 'Some photos changed during scanning.';
        return [];
      }
      saved = detail.namedFaces ?? [];
      asset = detail.asset;
    }
    const { id, name, revision, rotation, tags } = asset;
    const linkedNames = saved.map(({ name }) => name);
    const positions = savedPositions(matches.faces, saved);
    return matches.faces.map(({ group, portrait, region }, index) => {
      const position = positions[index];
      if (position) {
        // Edits must reference the exact reviewed rectangle, even if a new
        // detection is offset by a pixel.
        const [left, top, width, height] = position.region;
        region = { left, top, width, height };
      }
      return {
        id,
        name,
        revision,
        tags,
        linkedNames,
        ...(position && { savedName: position.name }),
        portrait,
        region,
        match: group,
        ...(rotation && { rotation }),
      };
    });
  }
  try {
    if (!resume) await checkpointScan(null);
    if ((await analyze(worker, reserved, signal)) !== 'ready') {
      throw new Error('Unexpected response from the face matcher.');
    }
    let count = resume?.detections.length ?? 0;
    let processed = resume ? [...resume.processed] : [];
    if (resume) {
      update({ ...progress }, []);
      const photos = new Map<string, PeopleDetection[]>();
      for (const face of resume.detections) {
        const list = photos.get(face.id) ?? [];
        list.push(face);
        photos.set(face.id, list);
      }
      for (const [asset_id, detections] of photos) {
        signal.throwIfAborted();
        const { asset, namedFaces } = await libraryData({ kind: 'detail', asset_id }, 'detail');
        if (
          asset.id !== asset_id ||
          detections.some(
            (d) =>
              d.revision !== asset.revision || d.rotationVersion !== (asset.rotation?.version ?? 0),
          )
        ) {
          progress.omitted += detections.length;
          progress.issue ||= 'Some photos changed during recovery.';
          continue;
        }
        const faces = await scanPhoto(asset, detections, namedFaces);
        update({ ...progress }, faces);
      }
    }
    do {
      signal.throwIfAborted();
      const page = await libraryData(
        { kind: 'query', query: { ...defaultQuery, sort: 'added', rootId }, cursor, limit: 32 },
        'page',
      );
      progress.total = page.total;
      update({ ...progress }, []);
      if (processed.some((id, index) => page.assets[index]?.id !== id)) {
        throw new Error('The library order changed. Start a fresh scan to avoid skipping photos.');
      }
      for (const asset of page.assets.slice(processed.length)) {
        signal.throwIfAborted();
        const found = await scanPhoto(asset);
        count += found.length;
        progress.checked++;
        processed.push(asset.id);
        const waiting = await checkpointScan({
          rootId,
          cursor,
          processed: [...processed],
          offset,
          checked: progress.checked,
          total: progress.total,
          scanned: progress.scanned,
          skipped: progress.skipped,
          omitted: progress.omitted,
          detections: found.map(({ id, revision, rotation, match, region }) => ({
            id,
            revision,
            rotationVersion: rotation?.version ?? 0,
            group: match,
            region: [region.left, region.top, region.width, region.height],
          })),
        });
        update({ ...progress }, found);
        if (waiting) await pollTurn(signal, waiting);
      }
      processed = [];
      cursor = page.nextCursor;
      // Leave room for one complete page of 32 photos with up to 16 faces each.
    } while (cursor && count <= 5000 - 32 * 16);
    return { next: cursor, progress };
  } finally {
    worker.terminate();
  }
}
