import type { NamedFace } from '../../bindings';

// Compare with the first face in each group. A chain of weak matches must
// not pull two unrelated faces together. Each photo can contribute once.
export class FaceGroups {
  private anchors: Float32Array[] = [];

  hasAnchor(group: number) {
    return this.anchors[group] !== undefined;
  }

  restore(group: number, descriptor: Float32Array) {
    this.anchors[group] ??= descriptor;
  }

  reserve(count: number) {
    // Leave holes for unavailable photos. forEach ignores empty slots.
    this.anchors.length = count;
  }

  assign(descriptors: Float32Array[]) {
    const used = new Set<number>();
    return descriptors.map((face) => {
      let best = 0.5 ** 2;
      let group = this.anchors.length;
      this.anchors.forEach((anchor, index) => {
        if (used.has(index)) return;
        let distance = 0;
        for (let i = 0; i < anchor.length; i++) {
          distance += (anchor[i]! - face[i]!) ** 2;
          if (distance >= best) return;
        }
        if (distance < best) {
          best = distance;
          group = index;
        }
      });
      if (group === this.anchors.length) this.anchors.push(face);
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
