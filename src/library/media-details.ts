import { STORAGE_FILE_TYPES, type AssetSummary } from '../bindings';

const videoTypes = new Set<string>(STORAGE_FILE_TYPES.find(([type]) => type === 'Videos')?.[1]);

export function isVideo(asset: Pick<AssetSummary, 'extension' | 'detectedFormat'>) {
  const detected = asset.detectedFormat?.toLowerCase();
  if (detected && ['mpeg-ts', 'm2ts', 'mpeg-ps', 'asf', 'flv'].includes(detected)) return true;
  return videoTypes.has(detected || asset.extension?.toLowerCase() || '');
}

// The two metadata workers return one bounded JSON record. Treat all tags
// as optional data, including those from older or imported catalogs.
export function mediaDetails(raw: string | null): [string, string][] {
  if (!raw || raw.length > 1024 * 1024) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed) || !parsed[0] || typeof parsed[0] !== 'object') return [];
  const fields: Record<string, unknown> = parsed[0];
  function text(key: string) {
    const value = fields[key];
    return typeof value === 'string' ? value.trim().slice(0, 256) : '';
  }
  function positive(key: string) {
    const value = fields[key];
    const n =
      typeof value === 'number'
        ? value
        : /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text(key))
          ? Number(value)
          : 0;
    return Number.isFinite(n) && n > 0 && n < 1e9 ? n : 0;
  }
  const rows: [string, string][] = [];
  const add = (label: string, value: string) => {
    if (value) rows.push([label, value]);
  };
  add('Video codec', text('VideoCodec'));
  add('Audio codec', text('AudioCodec'));
  add('Color primaries', text('ColorPrimaries'));
  add('Transfer function', text('TransferCharacteristics'));
  add('Color matrix', text('MatrixCoefficients'));
  const duration = positive('Duration');
  if (duration) {
    const h = Math.floor(duration / 3600);
    const minutes = Math.floor(duration / 60) % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    add(
      'Duration',
      duration < 1
        ? `${Math.max(1, Math.round(duration * 1000))} ms`
        : `${h ? h + ':' + pad(minutes) : minutes}:${pad(Math.floor(duration % 60))}`,
    );
  }
  const fps = positive('VideoFrameRate');
  if (fps) add('Frame rate', `${Number(fps.toFixed(3))} fps`);
  add('Lens', text('LensModel') || text('LensMake'));
  const focal = positive('FocalLength'),
    aperture = positive('FNumber'),
    exposure = positive('ExposureTime'),
    iso = positive('ISO');
  if (focal) add('Focal length', `${Number(focal.toFixed(1))} mm`);
  if (aperture) add('Aperture', `f/${Number(aperture.toFixed(2))}`);
  if (exposure)
    add(
      'Exposure',
      exposure < 0.5 ? `1/${Math.round(1 / exposure)} s` : `${Number(exposure.toFixed(3))} s`,
    );
  if (iso && Number.isInteger(iso)) add('ISO', String(iso));
  const space = fields.ColorSpace;
  add(
    'Color profile',
    text('ProfileDescription') ||
      text('ICCProfileStatus') ||
      (space === 1 || space === '1' ? 'sRGB' : space === 2 || space === '2' ? 'Adobe RGB' : ''),
  );
  if (fields.ExifPartial === true) add('EXIF', 'Some camera details could not be read.');
  return rows;
}
