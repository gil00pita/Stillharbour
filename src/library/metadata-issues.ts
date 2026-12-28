import type { MetadataIssue } from '@/bindings';

export const metadataIssues: Record<MetadataIssue, string> = {
  location: 'Missing location',
  capture: 'Missing capture date',
  camera: 'Missing camera information',
  tags: 'Missing keywords or tags',
  creator: 'Missing creator',
  copyright: 'Missing copyright',
  invalid: 'Invalid date or coordinates',
  unknown: 'Unknown or incomplete metadata',
};
