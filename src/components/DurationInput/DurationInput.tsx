import { Field, Flex } from '@chakra-ui/react';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { durationMs, type DurationUnit } from '@/utils/duration-ms';

export function DurationInput({
  label,
  amount,
  unit,
  disabled,
  onAmount,
  onUnit,
}: {
  label: string;
  amount: string;
  unit: DurationUnit;
  disabled: boolean;
  onAmount: (amount: string) => void;
  onUnit: (unit: DurationUnit) => void;
}) {
  return (
    <Flex gap="3" align="start" wrap="wrap">
      <Field.Root
        required
        disabled={disabled}
        invalid={durationMs(amount, unit) === null}
        flex="1"
        minW="10rem"
      >
        <Field.Label>{label}</Field.Label>
        <Input
          type="number"
          min="1"
          step="1"
          value={amount}
          onChange={(event) => onAmount(event.target.value)}
        />
        <Field.ErrorText>Enter a whole number, up to 366 days.</Field.ErrorText>
      </Field.Root>
      <Field.Root disabled={disabled} w="10rem">
        <Field.Label>Unit</Field.Label>
        <NativeSelect value={unit} onChange={(event) => onUnit(event.target.value as DurationUnit)}>
          <option value="hours">Hours</option>
          <option value="days">Days</option>
        </NativeSelect>
      </Field.Root>
    </Flex>
  );
}
