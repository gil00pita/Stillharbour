import { expect, it } from 'vitest';
import { isVideo } from './media-details';

it.each(['MP4', 'mOv', 'AVI', 'M4V', '3GP', '3g2'])(
  'recognises %s clips before and after metadata arrives',
  (extension) => {
    expect(isVideo({ extension, detectedFormat: null })).toBe(true);
    expect(isVideo({ extension: '', detectedFormat: extension })).toBe(true);
    expect(isVideo({ extension, detectedFormat: 'JPEG' })).toBe(false);
  },
);
