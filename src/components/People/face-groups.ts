// Compare with the first face in each group. A chain of weak matches must
// not pull two unrelated faces together. Each photo can contribute once.
export class FaceGroups {
  private anchors: Float32Array[] = [];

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

export type Matches = { faces: { group: number; portrait: string }[]; omitted: number };
