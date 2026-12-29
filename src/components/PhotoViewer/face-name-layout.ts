import type { NamedFace } from '../../bindings';

type Label = { width: number; height: number; region: NamedFace['region'] };

export function placeFaceNames(width: number, height: number, labels: Label[]) {
  // Saved regions are already rotated, in the centred square enclosing the
  // photo. The viewer frame excludes the square's letterboxing.
  const side = Math.max(width, height);
  const occupied: { left: number; right: number; top: number; bottom: number }[] = [];
  return labels.map(({ region: [x, y, w, h], width: labelWidth, height: labelHeight }) => {
    const centre = (width - side) / 2 + (x + w / 2) * side;
    const faceTop = (height - side) / 2 + y * side;
    const below = faceTop + h * side + 8;
    const above = faceTop - labelHeight - 8;
    const left = Math.max(0, Math.min(centre - labelWidth / 2, width - labelWidth));
    const right = left + labelWidth;
    const fits = (top: number) =>
      top >= 0 &&
      top + labelHeight <= height &&
      !occupied.some(
        (box) =>
          left < box.right + 4 &&
          right + 4 > box.left &&
          top < box.bottom + 4 &&
          top + labelHeight + 4 > box.top,
      );
    let top = below;
    if (!fits(below)) {
      if (fits(above)) top = above;
      else {
        // Stagger neighbouring names in tight group photos.
        const next = occupied
          .map((box) => box.bottom + 4)
          .filter((candidate) => candidate >= below && fits(candidate));
        top = Math.max(0, Math.min(below, height - labelHeight));
        if (next.length) top = Math.min(...next);
      }
    }
    occupied.push({ left, right, top, bottom: top + labelHeight });
    return {
      left,
      top,
      above: top < faceTop,
      pointer: Math.max(8, Math.min(labelWidth - 8, centre - left)),
    };
  });
}
