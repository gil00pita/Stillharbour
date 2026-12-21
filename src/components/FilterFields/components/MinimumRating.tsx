import { Field, Flex, RatingGroup, Text } from '@chakra-ui/react';
import { Star } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { focusRing } from '../../../theme/focus-ring';

function ratingLabel(value: number) {
  if (!value) return 'Any rating';
  if (value === 5) return '5 stars';
  return `${value} ${value === 1 ? 'star' : 'stars'} or higher`;
}

export function MinimumRating({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled: boolean;
  onChange: (rating: number | null) => void;
}) {
  return (
    <Field.Root unstyled disabled={disabled} gridColumn="1 / -1">
      <RatingGroup.Root
        value={value}
        count={5}
        disabled={disabled}
        translations={{ ratingValueText: ratingLabel }}
        onValueChange={({ value }) => onChange(value > 0 ? value : null)}
      >
        <RatingGroup.HiddenInput />
        <Flex justify="space-between" align="center" gap="2">
          <RatingGroup.Label>Minimum rating</RatingGroup.Label>
          <Text as="span" fontSize="sm">
            {ratingLabel(value)}
          </Text>
        </Flex>
        <Flex justify="space-between" align="center" mt="2">
          <RatingGroup.Control display="flex">
            {[1, 2, 3, 4, 5].map((index) => (
              <RatingGroup.Item
                key={index}
                index={index}
                aria-checked={index === value}
                display="grid"
                placeItems="center"
                boxSize="control"
                borderRadius="control"
                cursor="pointer"
                color="fg.secondary"
                _focusVisible={focusRing}
                _highlighted={{ color: 'brand.solid', '& svg': { fill: 'currentColor' } }}
              >
                <AppIcon icon={Star} size={22} />
              </RatingGroup.Item>
            ))}
          </RatingGroup.Control>
          {value > 0 && (
            <Button type="button" aria-label="Clear minimum rating" onClick={() => onChange(null)}>
              Clear
            </Button>
          )}
        </Flex>
      </RatingGroup.Root>
    </Field.Root>
  );
}
