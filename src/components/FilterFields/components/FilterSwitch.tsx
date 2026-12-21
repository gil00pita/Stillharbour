import { Field, Switch } from '@chakra-ui/react';
import { focusRing } from '../../../theme/focus-ring';

export function FilterSwitch({
  label,
  checked,
  disabled,
  title,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  title?: string;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <Field.Root unstyled disabled={disabled}>
      <Switch.Root
        checked={checked}
        disabled={disabled}
        onCheckedChange={({ checked }) => onChange?.(checked)}
        title={title}
        position="relative"
        display="flex"
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        minH="control"
        gap="3"
        cursor="pointer"
        _disabled={{ cursor: 'default', opacity: 0.65 }}
      >
        <Switch.HiddenInput role="switch" />
        <Switch.Label fontSize="sm">{label}</Switch.Label>
        <Switch.Control
          display="flex"
          alignItems="center"
          flexShrink="0"
          width="control"
          height="1.6rem"
          px="1"
          borderRadius="1rem"
          bg="switch.track"
          _checked={{ bg: 'switch.checked', justifyContent: 'flex-end' }}
          _focusVisible={focusRing}
        >
          <Switch.Thumb
            boxSize="1rem"
            borderRadius="50%"
            bg="switch.thumb"
            _checked={{ bg: 'switch.checkedThumb' }}
          />
        </Switch.Control>
      </Switch.Root>
    </Field.Root>
  );
}
