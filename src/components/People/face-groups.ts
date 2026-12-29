import type { NamedFace } from '../../bindings';
import type { FaceBackend } from './face-inference';

export const MAX_REFERENCES = 3;
const DIRECT = 0.5 ** 2;
const PRIMARY_LIMIT = 0.58 ** 2;
const SUPPORT = 0.4 ** 2;
const DISTINCT = 0.1 ** 2;
const EXTENSION_MARGIN = 0.025;

function distance(a: Float32Array, b: Float32Array, limit = Infinity) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i]! - b[i]!) ** 2;
    if (sum >= limit) return Infinity;
  }
  return sum;
}

// Keep the original example fixed. Only direct matches can teach the group
// another pose, so accepting a supported match cannot start a chain.
function remember(examples: Float32Array[], face: Float32Array) {
  const primary = examples[0]!;
  if (distance(primary, face) >= DIRECT || examples.some((ref) => distance(ref, face) < DISTINCT))
    return;
  if (examples.length < MAX_REFERENCES) {
    examples.push(face);
    return;
  }
  // Keep the pair that covers the widest range alongside the fixed example.
  const spread = (a: Float32Array, b: Float32Array) =>
    Math.min(distance(primary, a), distance(primary, b), distance(a, b));
  const [, a, b] = examples;
  const current = spread(a!, b!);
  const withA = spread(a!, face);
  const withB = spread(b!, face);
  if (Math.max(withA, withB) > current) examples[withA >= withB ? 2 : 1] = face;
}

export class FaceGroups {
  private readonly references: Float32Array[][] = [];

  restore(group: number, descriptor: Float32Array) {
    const examples = this.references[group];
    if (examples) remember(examples, descriptor);
    else this.references[group] = [descriptor];
  }

  reserve(count: number) {
    // Leave holes for unavailable photos. forEach ignores empty slots.
    this.references.length = count;
  }

  assign(descriptors: Float32Array[]) {
    const used = new Set<number>();
    return descriptors.map((face) => {
      let best = Infinity;
      let second = Infinity;
      let extended = false;
      let group = this.references.length;
      this.references.forEach((examples, index) => {
        if (used.has(index)) return;
        const primary = distance(examples[0]!, face, PRIMARY_LIMIT);
        if (primary === Infinity) return;
        let nearest = SUPPORT;
        for (let i = 1; i < examples.length; i++)
          nearest = Math.min(nearest, distance(examples[i]!, face, nearest));
        // A weaker first match needs independent close support. Average
        // squared distances so one very close example can't dominate.
        const score = nearest < SUPPORT ? Math.min(primary, (primary + nearest) / 2) : primary;
        if (score < best) {
          second = best;
          best = score;
          extended = primary >= DIRECT;
          group = index;
        } else second = Math.min(second, score);
      });
      // Leave ambiguous extensions for review in their own group.
      if (best >= DIRECT || (extended && second - best < EXTENSION_MARGIN))
        group = this.references.length;
      this.restore(group, face);
      used.add(group);
      return group;
    });
  }
}

// The review tile contains the rotated preview centred in a square.
export function faceRegion(
  width: number,
  height: number,
  box: { x: number; y: number; width: number; height: number },
) {
  const side = Math.max(width, height);
  // The detector can report a box extending beyond a cropped face at the edge.
  const left = Math.max(0, box.x);
  const top = Math.max(0, box.y);
  return {
    left: ((side - width) / 2 + left) / side,
    top: ((side - height) / 2 + top) / side,
    width: (Math.min(width, box.x + box.width) - left) / side,
    height: (Math.min(height, box.y + box.height) - top) / side,
  };
}

export type Matches = {
  backend?: FaceBackend;
  faces: { group: number; portrait: string; region: ReturnType<typeof faceRegion> }[];
  omitted: number;
};

function overlap(
  { left, top, width, height }: ReturnType<typeof faceRegion>,
  [x, y, w, h]: NamedFace['region'],
) {
  const intersection =
    Math.max(0, Math.min(left + width, x + w) - Math.max(left, x)) *
    Math.max(0, Math.min(top + height, y + h) - Math.max(top, y));
  return intersection / (width * height + w * h - intersection);
}

// Reuse a reviewed position only on this photo, with a strong, one-to-one
// intersection over union. Neither detection order nor group IDs identify it.
export function savedPositions(faces: Matches['faces'], saved: NamedFace[]) {
  const scores = faces.map(({ region }) => saved.map((face) => overlap(region, face.region)));
  return scores.map((row) => {
    const index = row.findIndex((score) => score >= 0.7);
    if (
      index < 0 ||
      row.filter((score) => score >= 0.5).length !== 1 ||
      scores.filter((other) => other[index]! >= 0.5).length !== 1
    )
      return undefined;
    return saved[index];
  });
}
