import { expect, it } from 'vitest';
import { isVideo, mediaDetails } from './media-details';

it('recognises detected stream containers and displays only reported sound and color tags', () => {
  for (const detectedFormat of ['MPEG-TS', 'MPEG-PS', 'ASF', 'M2TS', 'FLV']) {
    expect(isVideo({ extension: 'bin', detectedFormat })).toBe(true);
  }
  expect(
    mediaDetails(
      JSON.stringify([
        {
          AudioCodec: 'Opus',
          ColorPrimaries: 'BT.2020',
          TransferCharacteristics: 'HLG',
          MatrixCoefficients: 'BT.2020 NCL',
        },
      ]),
    ),
  ).toEqual([
    ['Audio codec', 'Opus'],
    ['Color primaries', 'BT.2020'],
    ['Transfer function', 'HLG'],
    ['Color matrix', 'BT.2020 NCL'],
  ]);
});

it.each(['MP4', 'mOv', 'AVI', 'M4V', '3GP', '3g2'])(
  'recognises %s clips before and after metadata arrives',
  (extension) => {
    expect(isVideo({ extension, detectedFormat: null })).toBe(true);
    expect(isVideo({ extension: '', detectedFormat: extension })).toBe(true);
    expect(isVideo({ extension, detectedFormat: 'JPEG' })).toBe(false);
  },
);
