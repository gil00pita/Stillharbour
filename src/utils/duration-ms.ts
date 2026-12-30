export type DurationUnit = 'hours' | 'days';

const hour = 3600000;

/** Whole hours or days up to the 366 day sharing limit, otherwise null. */
export function durationMs(amount: string, unit: DurationUnit) {
  const value = /^\d+$/.test(amount) ? Number(amount) : 0;
  const ms = value * (unit === 'days' ? 24 * hour : hour);
  return ms > 0 && ms <= 366 * 24 * hour ? ms : null;
}
