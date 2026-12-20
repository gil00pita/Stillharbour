import { expect, it } from 'vitest';
import { isVideo, mediaDetails } from '../media-details';

it('formats video metadata and recognizes both detected formats and uppercase extensions', () => {
  expect(isVideo({ extension: 'AVI', detectedFormat: null })).toBe(true);
  expect(isVideo({ extension: 'bin', detectedFormat: 'mov' })).toBe(true);
  expect(isVideo({ extension: 'avi', detectedFormat: 'JPEG' })).toBe(false);
  expect(
    mediaDetails(
      JSON.stringify([{ VideoCodec: 'H.264', Duration: 3661.1, VideoFrameRate: 29.97003 }]),
    ),
  ).toEqual([
    ['Video codec', 'H.264'],
    ['Duration', '1:01:01'],
    ['Frame rate', '29.97 fps'],
  ]);
});

it('keeps camera and profile details readable with numeric or string tags and ignores bad input', () => {
  expect(
    mediaDetails(
      JSON.stringify([
        {
          LensModel: 'Prime 50mm',
          FocalLength: 50,
          ExposureTime: '0.008',
          ISO: '400',
          FNumber: 2.8,
          ProfileDescription: 'Display P3',
        },
      ]),
    ),
  ).toEqual([
    ['Lens', 'Prime 50mm'],
    ['Focal length', '50 mm'],
    ['Aperture', 'f/2.8'],
    ['Exposure', '1/125 s'],
    ['ISO', '400'],
    ['Color profile', 'Display P3'],
  ]);
  for (const raw of [
    null,
    'garbage',
    '{}',
    '[]',
    '[{"ISO":-1,"FNumber":{},"ExposureTime":0,"LensModel":[],"VideoFrameRate":"NaN"}]',
  ])
    expect(mediaDetails(raw)).toEqual([]);
});
