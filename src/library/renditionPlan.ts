import {
  GALLERY_DECODED_BYTES,
  GALLERY_MAX_EDGE,
  RENDITION_EDGES,
  type AssetSummary,
  type ThumbnailKey,
} from '../bindings';
import type { PhotoRow } from './model';
import { displayDimensions } from './photoRotation';

const galleryEdges = RENDITION_EDGES.filter((edge) => edge >= 256 && edge <= GALLERY_MAX_EDGE);
export function pixelRatio(value: number) {
  return Number.isFinite(value) ? Math.max(1, Math.min(3, value)) : 1;
}
function decodedBytes(asset: AssetSummary, edge: number) {
  const ratio = asset.width && asset.height ? asset.width / asset.height : 1;
  return Math.max(1, Math.ceil(edge * Math.min(ratio, 1 / ratio))) * edge * 4;
}
function tileBytes(asset: AssetSummary, tier: number) {
  // Keep room for the largest possible cached fallback until the new image loads.
  return (
    decodedBytes(asset, galleryEdges[tier]!) + decodedBytes(asset, galleryEdges[tier - 1] ?? 32)
  );
}
export function galleryRenditions(rows: PhotoRow[], ratio: number, cover: boolean) {
  const entries = rows
    .flatMap((row) =>
      row.assets.map((asset, index) => ({
        asset,
        width: row.widths[index] ?? row.imageHeight,
        height: row.imageHeight,
      })),
    )
    .slice(0, 240);
  let remaining =
    GALLERY_DECODED_BYTES - entries.reduce((sum, entry) => sum + tileBytes(entry.asset, 0), 0);
  return new Map(
    entries.map(({ asset, width, height }) => {
      const source = displayDimensions(asset);
      const sourceWidth = source.width && source.width > 0 ? source.width : width;
      const sourceHeight = source.height && source.height > 0 ? source.height : height;
      const scale = cover
        ? Math.max(width / sourceWidth, height / sourceHeight)
        : Math.min(width / sourceWidth, height / sourceHeight);
      // A larger tier cannot add detail beyond the source pixels.
      const density = scale * pixelRatio(ratio);
      const required =
        Math.max(sourceWidth, sourceHeight) *
        (asset.width && asset.height ? Math.min(1, density) : density);
      let index = galleryEdges.findIndex((edge) => edge >= required);
      if (index < 0) index = galleryEdges.length - 1;
      // This is a decoded-pixel admission estimate, not a WebView/GPU RSS quota.
      const base = tileBytes(asset, 0);
      while (index > 0 && tileBytes(asset, index) - base > remaining) index--;
      const edge = galleryEdges[index]!;
      remaining -= tileBytes(asset, index) - base;
      return [asset.id, edge] as const;
    }),
  );
}

// Each native response already includes the best cached smaller tier.
// Asking for a separate placeholder would decode the same original twice.
export function galleryPreviewKeys(
  assets: readonly AssetSummary[],
  tiers: ReadonlyMap<string, number>,
): ThumbnailKey[] {
  return assets.slice(0, 240).map((asset) => ({
    assetId: asset.id,
    revision: asset.revision,
    edge: tiers.get(asset.id) ?? 256,
  }));
}
