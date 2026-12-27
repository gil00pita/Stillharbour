// Only the retained renderer window is laid out. Bound each node's outgoing
// edges as well, so hostile aspect ratios cannot make layout quadratic.
const MAX_ROW_PHOTOS = 64;
// Leave room for selection and favourite above the status and retry below it.
const MIN_TILE_WIDTH = 90;
const MIN_TILE_HEIGHT = 110;
export type JustifiedRow = { start: number; end: number; height: number; widths: number[] };

export function justifiedLayout(
  imageRatios: readonly number[],
  width: number,
  target: number,
  gutter: number,
) {
  // Only the tile is padded for extreme shapes. The image uses object-fit: contain.
  const ideal = Math.max(MIN_TILE_HEIGHT, target);
  const ratios = imageRatios.map((ratio) =>
    Math.min(width / MIN_TILE_HEIGHT, Math.max(MIN_TILE_WIDTH / ideal, ratio)),
  );
  const costs = new Float64Array(ratios.length + 1).fill(Infinity);
  const next = new Uint32Array(ratios.length);
  const heights = new Float64Array(ratios.length);
  costs[ratios.length] = 0;
  for (let start = ratios.length - 1; start >= 0; start--) {
    let sum = 0;
    let narrowest = Infinity;
    for (let end = start + 1; end <= Math.min(ratios.length, start + MAX_ROW_PHOTOS); end++) {
      sum += ratios[end - 1]!;
      narrowest = Math.min(narrowest, ratios[end - 1]!);
      const room = width - gutter * (end - start - 1);
      if (room <= 0) break;
      const fitted = room / sum;
      // Do not amortise one row's distortion cost across dozens of slivers.
      if (
        end > start + 1 &&
        (fitted < Math.max(MIN_TILE_HEIGHT, ideal * 0.5) || fitted * narrowest < MIN_TILE_WIDTH)
      )
        break;
      const final = end === ratios.length;
      const height = Math.min(fitted, ideal * (final || end === start + 1 ? 1 : 1.25));
      const deviation = (height - ideal) / ideal;
      const unused = Math.max(0, (room - sum * height) / width);
      // A small row cost avoids leaving an orphan simply to perfect earlier
      // rows. Sparse final rows may stay ragged; interior whitespace costs more.
      const cost =
        costs[end]! + 0.2 + deviation ** 2 + 4 * deviation ** 4 + unused ** 2 * (final ? 0.5 : 4);
      if (cost < costs[start]!) {
        costs[start] = cost;
        next[start] = end;
        heights[start] = height;
      }
    }
  }
  const rows: JustifiedRow[] = [];
  for (let start = 0; start < ratios.length;) {
    const end = next[start]!;
    const height = heights[start]!;
    rows.push({
      start,
      end,
      height,
      widths: ratios.slice(start, end).map((ratio) => height * ratio),
    });
    start = end;
  }
  return rows;
}
