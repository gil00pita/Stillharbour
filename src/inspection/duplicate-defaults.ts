import type { DuplicateOptions, PropertyRules } from '../bindings';

const initialRules: PropertyRules = {
  logic: 'all',
  filename: true,
  extension: false,
  size: false,
  modified: false,
  created: false,
  readonly: false,
  content: false,
  toleranceMillis: 0,
  name: { lowercase: false, ignoreWhitespace: false, ignoredCharacters: '', unicodeNfc: false },
};

export const exactDuplicateOptions: DuplicateOptions = {
  mode: 'exact_content',
  algorithm: 'blake3',
  rules: initialRules,
  excludeHardlinkedObjects: false,
};
