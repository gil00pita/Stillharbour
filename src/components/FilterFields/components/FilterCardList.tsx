import { Field, RadioCard, Text } from '@chakra-ui/react';

export function FilterCardList({
  label,
  choices,
  value,
  disabled,
  onChange,
}: {
  label: 'Library' | 'Sort' | 'Scan photos in';
  choices: readonly { value: string; label: string; count?: number }[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field.Root unstyled disabled={disabled}>
      <RadioCard.Root
        name={`filter-${label.toLowerCase().replaceAll(' ', '-')}`}
        orientation="vertical"
        value={value}
        disabled={disabled}
        onValueChange={({ value }) => {
          if (value !== null) onChange(value);
        }}
        display="grid"
        containerType="normal"
        gap="2"
      >
        <RadioCard.Label mb="0" fontSize="sm">
          {label}
        </RadioCard.Label>
        {choices.map((choice) => (
          <RadioCard.Item key={choice.value} value={choice.value}>
            <RadioCard.ItemHiddenInput />
            <RadioCard.ItemControl
              display="flex"
              alignItems="center"
              gap="3"
              px="3"
              py="2"
              borderRadius="control"
              bg="bg.input"
            >
              <RadioCard.ItemIndicator
                position="static"
                flexShrink="0"
                borderColor="fg.secondary"
              />
              <RadioCard.ItemText
                display="flex"
                alignItems="center"
                justifyContent="space-between"
                gap="2"
                flex="1"
                minW="0"
                pr="0"
                fontSize="sm"
                lineHeight="control"
                fontWeight={500}
                overflowWrap="anywhere"
              >
                <bdi>{choice.label}</bdi>
                {choice.count !== undefined && (
                  <Text as="span" color="fg.secondary" fontSize="xs" flexShrink="0">
                    {choice.count.toLocaleString()}
                  </Text>
                )}
              </RadioCard.ItemText>
            </RadioCard.ItemControl>
          </RadioCard.Item>
        ))}
      </RadioCard.Root>
    </Field.Root>
  );
}
