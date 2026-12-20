import type { AssetSummary } from '../bindings';

export function displayDimensions({ width, height, rotation }: AssetSummary) {
  return (rotation?.turns ?? 0) % 2 ? { width: height, height: width } : { width, height };
}

// The containing box has the final display dimensions. Size the unturned
// pixels against its opposite axes before rotating them around the centre.
export function photoTransform(turns: number) {
  const sideways = turns % 2 !== 0;
  return {
    position: 'absolute',
    width: sideways ? '100cqh' : '100%',
    height: sideways ? '100cqw' : '100%',
    maxWidth: 'none',
    inset: '50% auto auto 50%',
    transform: `translate(-50%, -50%) rotate(${turns * 90}deg)`,
  } as const;
}
