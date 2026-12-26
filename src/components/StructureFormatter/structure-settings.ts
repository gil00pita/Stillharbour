import type { OrganizationTemplate } from '../../bindings';
import { presets, type LayoutTab } from '@/components/OrganizationPresets';
import { pathParts } from '@/components/StructurePathBuilder';
import { readSetup } from '../../utils/setup-preferences';

function key(id: string) {
  return 'stillharbour.structure.v1.' + id;
}

export function readStructure(id?: string | null, initialLayout?: string): OrganizationTemplate {
  const fallback: OrganizationTemplate = {
    pattern: initialLayout ?? readSetup(id).layout,
    event: '',
    missingDate: 'undated',
  };
  if (!id) return fallback;
  try {
    const value = JSON.parse(localStorage.getItem(key(id)) ?? 'null');
    const policy = value?.missingDate;
    if (
      typeof value?.pattern !== 'string' ||
      !value.pattern ||
      value.pattern.length > 1024 ||
      typeof value.event !== 'string' ||
      value.event.length > 512 ||
      !['preserve', 'uppercase', 'lowercase', undefined].includes(value.filenameStemCase) ||
      (!['undated', 'block', 'skip'].includes(policy) && typeof policy?.custom !== 'string')
    )
      return fallback;
    return {
      pattern: value.pattern,
      event: value.event,
      missingDate: typeof policy === 'string' ? policy : { custom: policy.custom },
      ...(value.filenameStemCase && { filenameStemCase: value.filenameStemCase }),
    };
  } catch {
    return fallback;
  }
}

export function categoryFor(template: OrganizationTemplate): LayoutTab {
  const folders = pathParts(template.pattern).folders.join('/');
  return presets.find((p) => pathParts(p.pattern).folders.join('/') === folders)?.group ?? 'custom';
}

export function saveStructure(id: string, template: OrganizationTemplate) {
  try {
    localStorage.setItem(key(id), JSON.stringify(template));
  } catch {
    throw new Error('Could not save the folder structure. Check local storage and try again.');
  }
}
