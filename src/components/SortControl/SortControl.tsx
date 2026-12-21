import { Field } from '@chakra-ui/react';
import { NativeSelect } from '@/components/NativeSelect';
import { LIBRARY_SORTS } from './sorts';

export function SortControl({
  value,
  onChange,
  label = 'Sort',
  disabled = false,
}: {
  value: string;
  onChange: (sort: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Field.Root asChild unstyled>
      <label>
        <Field.Label asChild unstyled>
          <span>Sort</span>
        </Field.Label>
        <NativeSelect
          aria-label={label}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {LIBRARY_SORTS.map((sort) => (
            <option key={sort.value} value={sort.value}>
              {sort.label}
            </option>
          ))}
        </NativeSelect>
      </label>
    </Field.Root>
  );
}
