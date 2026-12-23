import { folderDisplayPath } from '@/utils/folder-display-path';
import {
  STORAGE_FILE_TYPES,
  type InspectionFinding,
  type InspectionVolume,
  type VolumeFileType,
} from '../../bindings';
import { byteValue } from '../../inspection/treemap';
import { colors } from '../../theme/colors';

export const categories = STORAGE_FILE_TYPES.map(([label]) => label);
export type Category = (typeof categories)[number];
const extensions = new Map<string, Category>();
for (const [label, suffixes] of STORAGE_FILE_TYPES) {
  for (const suffix of suffixes) extensions.set(suffix, label);
}
export const categoryColors: Record<Category, string> = {
  Videos: colors.prism.pink.value,
  'Photos & RAW': colors.prism.orange.value,
  Audio: colors.prism.yellow.value,
  Documents: colors.prism.blue.value,
  Archives: colors.prism.violet.value,
  'Design files': colors.prism.green.value,
  'Other files': colors.neutral[500].value,
};
export const ageColors = {
  'Last 30 days': '#507969',
  'Last year': '#677b53',
  '1–3 years': '#8b7850',
  'Over 3 years': '#85606c',
  'Unknown date': '#646b70',
};
export type CameraRecord = { label: string | null; error?: string };
export type CameraRecords = Record<string, CameraRecord>;
export type Filters = {
  search: string;
  category: string;
  minimum: string;
  age: string;
  camera: string;
};
export const emptyFilters: Filters = { search: '', category: '', minimum: '', age: '', camera: '' };

export function categoryOf(file: InspectionFinding): Category {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  return extensions.get(extension) ?? 'Other files';
}
export function ageOf(file: InspectionFinding, now = Date.now()): keyof typeof ageColors {
  const time = file.filesystemModified ? Date.parse(file.filesystemModified) : NaN;
  if (!Number.isFinite(time) || time > now) return 'Unknown date';
  const days = (now - time) / 86_400_000;
  return days <= 30
    ? 'Last 30 days'
    : days <= 365
      ? 'Last year'
      : days <= 365 * 3
        ? '1–3 years'
        : 'Over 3 years';
}
export function cameraOf(file: InspectionFinding, cameras: CameraRecords): string {
  return file.isMedia ? cameras[file.id]?.label || 'Unknown camera' : 'Not camera media';
}
export function colorOf(file: InspectionFinding, mode: string, cameras: CameraRecords): string {
  if (mode === 'Age') return ageColors[ageOf(file)];
  if (mode !== 'Camera') return categoryColors[categoryOf(file)];
  const camera = cameraOf(file, cameras);
  if (camera === 'Unknown camera' || camera === 'Not camera media') return '#646b70';
  // Stable identity-derived colour; no inference about camera class or manufacturer.
  const hash = Array.from(camera).reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 0);
  return `hsl(${Math.abs(hash) % 360} 22% 38%)`;
}
export function totalBytes(files: InspectionFinding[]): string {
  return files.reduce((sum, file) => sum + byteValue(file.bytes), 0n).toString();
}
export function matches(
  file: InspectionFinding,
  filters: Filters,
  cameras: CameraRecords,
): boolean {
  const text = `${file.name} ${folderDisplayPath(file.displayPath)}`.toLocaleLowerCase();
  const camera = cameraOf(file, cameras);
  return (
    (!filters.search || text.includes(filters.search.toLocaleLowerCase())) &&
    (!filters.category || categoryOf(file) === filters.category) &&
    (!filters.minimum || byteValue(file.bytes) >= byteValue(filters.minimum)) &&
    (!filters.age || ageOf(file) === filters.age) &&
    (!filters.camera ||
      (filters.camera === 'Known camera'
        ? camera !== 'Unknown camera' && camera !== 'Not camera media'
        : camera === filters.camera))
  );
}
export function pathParts(path: string): string[] {
  // Display-only navigation. These labels never become filesystem/IPC inputs.
  return folderDisplayPath(path).replaceAll('\\', '/').split('/').filter(Boolean);
}
export function percentage(bytes: string, total: string): string {
  const denominator = byteValue(total);
  if (denominator === 0n || byteValue(bytes) === 0n) return '0%';
  const tenths = (byteValue(bytes) * 1000n) / denominator;
  return tenths === 0n ? '<0.1%' : `${Number(tenths) / 10}%`;
}

export function proportionalWidth(bytes: string, total: string): string {
  const denominator = byteValue(total);
  return denominator === 0n ? '0%' : `${(Number(byteValue(bytes)) / Number(denominator)) * 100}%`;
}

export function driveSegments(total: string | null, available: string | null) {
  if (total === null || available === null) return null;
  const capacity = byteValue(total);
  const free = byteValue(available);
  if (capacity === 0n || free > capacity) return null;
  return { capacity: total, used: String(capacity - free), free: available };
}

function loadedFileTypes(files: InspectionFinding[], rootIds?: string[]): VolumeFileType[] {
  const roots = rootIds && new Set(rootIds);
  const groups = new Map<Category, InspectionFinding[]>();
  for (const file of files) {
    if (roots && !roots.has(file.rootId)) continue;
    const category = categoryOf(file);
    const group = groups.get(category) ?? [];
    group.push(file);
    groups.set(category, group);
  }
  return [...groups].map(([category, entries]) => ({
    category,
    files: entries.length,
    logicalBytes: totalBytes(entries),
    allocatedBytes: entries.every(
      (entry) => entry.objectId && entry.links === '1' && entry.reportedAllocatedBytes !== null,
    )
      ? entries
          .reduce((total, entry) => total + byteValue(entry.reportedAllocatedBytes!), 0n)
          .toString()
      : null,
  }));
}

export function storageBreakdown(volume: InspectionVolume | undefined, files: InspectionFinding[]) {
  const drive = volume && driveSegments(volume.totalBytes, volume.availableBytes);
  const types = volume?.fileTypes ?? loadedFileTypes(files, volume?.rootIds);
  const groups = categories.flatMap((category) => {
    const group = types.find((item) => item.category === category);
    return group ? [{ ...group, category }] : [];
  });
  const logical = groups.reduce((sum, group) => sum + byteValue(group.logicalBytes), 0n);
  const allocated = groups.reduce((sum, group) => sum + byteValue(group.allocatedBytes ?? '0'), 0n);
  const overcount = Boolean(drive && allocated > byteValue(drive.used));
  const segments = groups.map((group) => ({
    ...group,
    bytes: !drive ? group.logicalBytes : overcount ? null : group.allocatedBytes,
  }));
  return {
    drive: drive && {
      ...drive,
      other: String(byteValue(drive.used) - (overcount ? 0n : allocated)),
    },
    segments,
    total: drive?.capacity ?? logical.toString(),
    overcount,
  };
}
