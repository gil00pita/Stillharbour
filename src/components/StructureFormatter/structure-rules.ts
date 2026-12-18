import type { LibraryOrganizationPreview, OrganizationTemplate } from '../../bindings';
import type { LayoutTab } from '@/components/OrganizationPresets';
import { pathParts, withFolders } from '@/components/StructurePathBuilder';

export const filenamePatterns = {
  original: '{original_stem}.{ext}',
  date_original: '{capture:%Y%m%d_%H%M%S}_{original_stem}.{ext}',
  sequence: '{sequence:04}.{ext}',
} as const;
export type FilenameChoice = keyof typeof filenamePatterns;
export function filenameChoice(pattern: string): FilenameChoice | 'custom' {
  const filename = pathParts(pattern).filename;
  return (
    (Object.keys(filenamePatterns) as FilenameChoice[]).find(
      (key) => filenamePatterns[key] === filename,
    ) ?? 'custom'
  );
}
export function withFilename(pattern: string, choice: FilenameChoice) {
  return withFolders(pathParts(pattern).folders, filenamePatterns[choice]);
}
export function customFolderError(policy: OrganizationTemplate['missingDate']) {
  if (typeof policy === 'string') return '';
  const name = policy.custom;
  if (!name.trim()) return 'Enter a folder name.';
  if (/[/\\:*?"<>|\p{Cc}]/u.test(name) || /[. ]$/.test(name))
    return 'Use one folder name without path separators, forbidden characters or a trailing dot or space.';
  const base = name.split('.')[0]?.trimEnd() ?? '';
  if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])$/i.test(base))
    return 'Choose a name that is not reserved by Windows.';
  if (new TextEncoder().encode(name).length > 255) return 'Use at most 255 UTF-8 bytes.';
  return '';
}
export type SessionPreset = {
  id: string;
  name: string;
  category: LayoutTab;
  template: OrganizationTemplate;
};
const sessions = new Map<string, SessionPreset[]>();
export function sessionPresets(catalog: string): SessionPreset[] {
  return sessions.get(catalog) ?? [];
}
export function saveSessionPreset(catalog: string, preset: SessionPreset) {
  const error = customFolderError(preset.template.missingDate);
  if (error) throw new Error(error);
  const presets = sessionPresets(catalog);
  if (presets.length >= 20)
    throw new Error('This session already has 20 presets. Remove one before saving another.');
  const name = preset.name.trim();
  if (!name || name.length > 80) throw new Error('Use a preset name of 1–80 characters.');
  if (presets.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
    throw new Error('A session preset already has this name. Choose another name.');
  if (!sessions.has(catalog) && sessions.size >= 32)
    throw new Error(
      'Session preset storage is full. Remove presets in another catalog before saving here.',
    );
  const next = [...presets, { ...preset, name, template: structuredClone(preset.template) }];
  sessions.set(catalog, next);
  return next;
}
export function removeSessionPreset(catalog: string, id: string) {
  const next = sessionPresets(catalog).filter((preset) => preset.id !== id);
  if (next.length) sessions.set(catalog, next);
  else sessions.delete(catalog);
  return next;
}

export function simulationAvailable(
  preview: LibraryOrganizationPreview | null,
  stale: boolean,
  paging: boolean,
) {
  if (!preview?.complete || !preview.summary || stale || paging) return false;
  return preview.summary.moves + preview.summary.renames > 0;
}
