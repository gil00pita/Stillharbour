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
import { MAX_REFERENCES, savedPositions, type Matches } from './face-groups';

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
  reused?: number;
  backend?: Matches['backend'];
  preparing?: { current: number; total: number };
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

export async function waitForScanSlot(signal: AbortSignal, queued: (id?: string) => void) {
  for (;;) {
    signal.throwIfAborted();
    const response = await library({ kind: 'begin_people_scan' });
    if (response.kind === 'people_scan_waiting') {
      try {
        queued(response.data);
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
  referencesOnly = false,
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
    worker.postMessage(restore ? { png, restore, ...(referencesOnly && { referencesOnly }) } : png);
  });
}

function facesWithNames(asset: AssetSummary, matches: Matches, saved: NamedFace[]) {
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

export interface SavedPeople {
  checked: number;
  keys: string[];
  anchors: Map<string, { asset: AssetSummary; faces: PeopleDetection[] }>;
  groups: Group[];
  next: string | null;
}

// Read only matching revisions. No matcher or source reads on page open.
// Keep each view within the same detection bound as a live batch.
export async function readSavedPeople(
  rootId: string | null,
  signal: AbortSignal,
  after: string | null = null,
) {
  const data: SavedPeople = { checked: 0, keys: [], anchors: new Map(), groups: [], next: null };
  const index = new Map<string, number>();
  const referenceCounts: number[] = [];
  let count = 0;
  do {
    signal.throwIfAborted();
    const page = await libraryData(
      { kind: 'people_cache_page', root_id: rootId, after },
      'people_cache',
    );
    signal.throwIfAborted();
    data.checked += page.checked;
    for (const { asset, namedFaces, faces } of page.photos) {
      if (count + faces.length > 5000) {
        data.next = after;
        return data;
      }
      const matches: Matches = {
        omitted: 0,
        faces: faces.map(({ key, region }) => {
          let group = index.get(key);
          if (group === undefined) {
            group = data.keys.length;
            index.set(key, group);
            data.keys.push(key);
            referenceCounts.push(0);
          }
          // Decode a shared photo only once, even when it represents several groups.
          if (referenceCounts[group]! < MAX_REFERENCES) {
            const entry = data.anchors.get(asset.id) ?? { asset, faces: [] };
            if (!entry.faces.some((face) => face.group === group)) {
              entry.faces.push({
                id: asset.id,
                revision: asset.revision,
                rotationVersion: asset.rotation?.version ?? 0,
                group,
                region,
              });
              referenceCounts[group]!++;
              data.anchors.set(asset.id, entry);
            }
          }
          const [left, top, width, height] = region;
          return { group, portrait: '', region: { left, top, width, height } };
        }),
      };
      data.groups = addFaces(data.groups, facesWithNames(asset, matches, namedFaces));
      count += faces.length;
      after = asset.id;
    }
    after = page.next;
  } while (after);
  return data;
}

export async function scanPeople(
  rootId: string | null,
  cursor: string | null,
  signal: AbortSignal,
  update: (progress: Progress, faces: Face[]) => void,
  offset: number,
  resume: PeopleCheckpoint | null,
  cache?: { slot: string; saved: SavedPeople | null; changes: boolean },
): Promise<Results> {
  const progress: Progress = {
    checked: resume?.checked ?? 0,
    total: resume?.total ?? 0,
    scanned: resume?.scanned ?? 0,
    skipped: resume?.skipped ?? 0,
    omitted: resume?.omitted ?? 0,
    issue: '',
  };

  let worker: Worker | undefined;
  const previous = cache?.saved;
  const keys = previous?.keys.slice() ?? [];
  if (!previous && resume) {
    for (const face of resume.detections) if (face.cacheKey) keys[face.group] = face.cacheKey;
  }
  async function matcher() {
    if (worker) return worker;
    signal.throwIfAborted();
    worker = new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' });
    if ((await analyze(worker, previous ? keys.length : reserved, signal)) !== 'ready')
      throw new Error('Unexpected response from the face matcher.');
    if (previous && cache) {
      // Rebuild bounded references from saved boxes only when a new photo
      // needs matching. Skip full detection and review crops for these photos.
      let current = 0;
      for (const { asset, faces } of previous.anchors.values()) {
        signal.throwIfAborted();
        update(
          { ...progress, preparing: { current: ++current, total: previous.anchors.size } },
          [],
        );
        const turn = await library({ kind: 'poll_people_scan', id: cache.slot });
        if (turn.kind === 'people_scan_waiting') await pollTurn(signal, cache.slot);
        else if (turn.kind !== 'people_scan_slot' || turn.data !== cache.slot)
          throw new Error('Face scan stopped.');
        let preview: string;
        try {
          preview = await facePreview(asset, signal);
        } catch {
          signal.throwIfAborted();
          progress.issue ||= 'Some saved matches were unavailable for comparison.';
          continue;
        }
        const references = await analyze(worker, preview, signal, faces, true);
        if (references === 'ready') throw new Error('Unexpected response from the face matcher.');
        progress.backend = references.backend;
      }
    }
    return worker;
  }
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
    const matches = await analyze(await matcher(), png, signal, restore);
    if (matches === 'ready') throw new Error('Unexpected response from the face matcher.');
    progress.backend = matches.backend;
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
    if (cache && !restore) {
      const response = await library({
        kind: 'cache_people_photo',
        id: cache.slot,
        photo: {
          id: asset.id,
          revision: asset.revision,
          rotationVersion: asset.rotation?.version ?? 0,
          faces: matches.faces.map(({ group, region }) => ({
            key: (keys[group] ??= crypto.randomUUID()),
            region: [region.left, region.top, region.width, region.height],
          })),
        },
      });
      if (response.kind !== 'done') throw new Error('Could not save face scan results.');
    }
    return facesWithNames(asset, matches, saved);
  }
  try {
    if (!resume) await checkpointScan(null);
    if (!cache) await matcher();
    let count = resume?.detections.length ?? 0;
    let processed = resume ? [...resume.processed] : [];
    if (resume && !previous) {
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
      const remaining = page.assets.slice(processed.length);
      const hits = new Set(
        cache?.changes && remaining.length
          ? await libraryData(
              { kind: 'people_cache_hits', asset_ids: remaining.map((asset) => asset.id) },
              'people_cache_hits',
            )
          : [],
      );
      for (const [index, asset] of remaining.entries()) {
        signal.throwIfAborted();
        const reused = hits.has(asset.id);
        const found = reused ? [] : await scanPhoto(asset);
        if (reused) progress.reused = (progress.reused ?? 0) + 1;
        count += found.length;
        progress.checked++;
        processed.push(asset.id);
        const next = remaining[index + 1];
        if (reused && next && hits.has(next.id)) continue;
        const waiting = await checkpointScan({
          ...(cache && !cache.changes && { rescanAll: true }),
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
            ...(keys[match] && { cacheKey: keys[match] }),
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
    worker?.terminate();
  }
}
