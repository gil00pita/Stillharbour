import { Box, Field } from '@chakra-ui/react';
import type { DuplicateOptions } from '../../bindings';
import { InspectionChoiceCards, type InspectionChoice } from '@/components/InspectionChoiceCards';
const modes: readonly InspectionChoice<DuplicateOptions['mode']>[] = [
  { value: 'exact_content', label: 'Identical files' },
  { value: 'properties', label: 'File properties' },
  { value: 'normalized_pixels', label: 'PNG8 pixels' },
];
const algorithms: readonly InspectionChoice<DuplicateOptions['algorithm']>[] = [
  { value: 'blake3', label: 'BLAKE3' },
  { value: 'sha256', label: 'SHA-256' },
  { value: 'sha1', label: 'SHA-1' },
  { value: 'md5', label: 'MD5' },
  { value: 'direct_bytes', label: 'Direct bytes' },
];

export function DuplicateMatchOptions({
  options,
  onChange,
  disabled,
}: {
  options: DuplicateOptions;
  onChange: (options: DuplicateOptions) => void;
  disabled: boolean;
}) {
  return (
    <Box
      className="duplicate-match-options"
      css={{
        '& .inspection-choice-group + div, & .duplicate-advanced-options > label': {
          borderTop: '1px solid {colors.border}',
        },
      }}
    >
      <InspectionChoiceCards
        label="Match mode"
        value={options.mode}
        choices={modes}
        disabled={disabled}
        onChange={(mode) => onChange({ ...options, mode })}
      />
      <Box
        className="duplicate-advanced-options"
        display="grid"
        css={{
          '& > label': {
            justifyContent: 'space-between',
            my: 0,
            minH: '4rem',
            px: '5',
            py: '3',
            cursor: 'pointer',
            fontSize: 'md',
            fontWeight: 500,
          },
        }}
      >
        <InspectionChoiceCards
          label="Content algorithm"
          value={options.algorithm}
          choices={algorithms}
          disabled={disabled}
          onChange={(algorithm) => onChange({ ...options, algorithm })}
        />
        <Field.Root asChild unstyled>
          <label>
            <span>Exclude hard links</span>
            <input
              type="checkbox"
              checked={options.excludeHardlinkedObjects}
              onChange={(event) =>
                onChange({ ...options, excludeHardlinkedObjects: event.target.checked })
              }
            />
          </label>
        </Field.Root>
      </Box>
    </Box>
  );
}
