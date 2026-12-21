import { Field, Flex, Slider, Text } from '@chakra-ui/react';
import { useId, useState } from 'react';
import { SegmentedControl } from '@/components/SegmentedControl';
import { focusRing } from '../../../theme/focus-ring';
import type { AssetQuery } from '../../../bindings';

const units = [
  { label: 'KB', value: 'KB', digits: 3 },
  { label: 'MB', value: 'MB', digits: 6 },
  { label: 'GB', value: 'GB', digits: 9 },
] as const;
type Unit = (typeof units)[number];
type Bounds = Pick<AssetQuery, 'minBytes' | 'maxBytes'>;

function sizeLabel(bytes: string, unit: Unit) {
  if (!bytes) return 'No limit';
  const padded = bytes.padStart(unit.digits + 1, '0');
  const fraction = padded.slice(-unit.digits).replace(/0+$/, '');
  return `${padded.slice(0, -unit.digits)}${fraction ? '.' + fraction : ''} ${unit.label}`;
}

function sizeScale(unit: Unit, minBytes: string, maxBytes: string) {
  // Give small photos finer steps than large videos. Only slider indices use
  // numbers, so a saved byte limit never loses precision on a unit change.
  const sizes = new Set([minBytes, maxBytes].filter((s) => /^\d{1,19}$/.test(s)).map(BigInt));
  const factor = 10n ** BigInt(unit.digits);
  let firstStep = factor / 10n;
  let lastStep = factor * 10n;
  for (const size of sizes) {
    while (size > 0n && firstStep > 1n && size < firstStep * 10n) firstStep /= 10n;
    while (size > lastStep * 100n) lastStep *= 10n;
  }
  for (let step = firstStep; step <= lastStep; step *= 10n) {
    for (let i = 1n; i <= 100n; i++) sizes.add(i * step);
  }
  const sorted = [...sizes]
    .filter((n) => n <= 9223372036854775807n)
    .sort((a, b) => (a < b ? -1 : 1));
  return { unit, steps: ['', ...sorted.map(String), ''] };
}

export function FileSizeRange({
  minBytes,
  maxBytes,
  disabled,
  onChange,
  onChangeEnd,
}: Bounds & { disabled: boolean; onChange: (bounds: Bounds) => void; onChangeEnd: () => void }) {
  const id = useId();
  // Keep the scale fixed throughout a drag, even when crossing a unit boundary.
  const [{ unit, steps }, setScale] = useState(() => sizeScale(units[1], minBytes, maxBytes));
  const end = steps.length - 1;
  const min = Math.max(0, steps.indexOf(minBytes));
  const max = steps.lastIndexOf(maxBytes);
  return (
    <Field.Root unstyled disabled={disabled} display="grid" gap="2" minW="0" gridColumn="1 / -1">
      <Flex align="center" justify="space-between" gap="3">
        <Text as="span" id={id} fontSize="xs" color="fg.secondary">
          File size
        </Text>
        <SegmentedControl
          labelledBy={id}
          choices={units}
          value={unit.value}
          disabled={disabled}
          onChange={(value) => {
            const next = units.find((item) => item.value === value);
            if (next) setScale(sizeScale(next, minBytes, maxBytes));
          }}
        />
      </Flex>
      <Slider.Root
        width="full"
        minW="0"
        aria-label={['Minimum file size', 'Maximum file size']}
        disabled={disabled}
        thumbAlignment="center"
        min={0}
        max={end}
        value={max < min ? [0, end] : [min, max]}
        getAriaValueText={({ value }) => sizeLabel(steps[value] ?? '', unit)}
        onValueChangeEnd={onChangeEnd}
        onValueChange={({ value: [low, high] }) => {
          if (low === undefined || high === undefined) return;
          const lower = steps[Math.min(low, end - 1)];
          const upper = steps[Math.max(high, 1)];
          if (lower !== undefined && upper !== undefined)
            onChange({ minBytes: lower, maxBytes: upper });
        }}
      >
        <Flex justify="space-between" gap="2" fontSize="sm" wrap="wrap">
          <Text as="span">Min · {sizeLabel(minBytes, unit)}</Text>
          <Text as="span">Max · {sizeLabel(maxBytes, unit)}</Text>
        </Flex>
        <Slider.Control mx="3" height="control" display="flex" alignItems="center" cursor="pointer">
          <Slider.Track width="full" height="0.375rem" borderRadius="control" bg="border.button">
            <Slider.Range height="full" borderRadius="control" bg="brand.solid" />
          </Slider.Track>
          <Slider.Thumbs
            boxSize="1.4rem"
            borderRadius="50%"
            border="2px solid {colors.brand.solid}"
            bg="bg.panel"
            cursor="grab"
            _focusVisible={focusRing}
            _active={{ cursor: 'grabbing' }}
          />
        </Slider.Control>
      </Slider.Root>
    </Field.Root>
  );
}
