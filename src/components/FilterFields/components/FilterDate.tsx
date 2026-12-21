import { DatePicker, Field, Portal } from '@chakra-ui/react';
import { CalendarDays } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { Input } from '@/components/Input';
import { parseFilterDate } from '@/utils/parse-filter-date';

export function FilterDate({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const date = parseFilterDate(value);
  const invalid = Boolean(value && !date);
  // Chakra clears its input on the next frame when a selected day becomes
  // incomplete. Keep the draft editable until it represents a calendar day.
  useEffect(() => {
    if (date) return;
    const field = input.current;
    if (!field) return;
    const caret = field.selectionStart;
    const frame = requestAnimationFrame(() => {
      if (field.value === value) return;
      field.value = value;
      field.setSelectionRange(caret, caret);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, date]);
  return (
    <Field.Root unstyled invalid={invalid}>
      <DatePicker.Root
        ref={root}
        openOnClick
        lazyMount
        unmountOnExit
        locale="en-CA"
        placeholder="YYYY-MM-DD"
        format={(day) => day.toString()}
        parse={parseFilterDate}
        value={date ? [date] : []}
        invalid={invalid}
        onValueChange={({ value }) => onChange(value[0]?.toString() ?? '')}
        positioning={{ strategy: 'fixed', placement: 'bottom-start', hideWhenDetached: true }}
        translations={{ content: label + ' calendar' }}
        display="grid"
        gap="2"
      >
        <DatePicker.Label>{label}</DatePicker.Label>
        <DatePicker.Context>
          {(picker) => (
            <DatePicker.Control position="relative">
              <DatePicker.Input
                asChild
                fixOnBlur={false}
                onChange={(event) => onChange(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    picker.setOpen(true);
                  }
                  if (event.key === 'Enter' && invalid) event.preventDefault();
                }}
              >
                <Input ref={input} maxLength={10} pe="control" />
              </DatePicker.Input>
              <DatePicker.IndicatorGroup
                position="absolute"
                insetEnd="3"
                insetY="0"
                display="flex"
                alignItems="center"
                color="fg.secondary"
                pointerEvents="none"
              >
                <AppIcon icon={CalendarDays} size={16} />
              </DatePicker.IndicatorGroup>
            </DatePicker.Control>
          )}
        </DatePicker.Context>
        {/* A body portal would be inert behind the native Filters dialog. */}
        <Portal container={root}>
          <DatePicker.Positioner>
            <DatePicker.Content
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  input.current?.focus({ preventScroll: true });
                }
              }}
              bg="bg.panel"
              color="fg"
              border="1px solid {colors.border.control}"
              borderRadius="panel"
              p="2"
              width="min(20rem, 85vw)"
              maxHeight="var(--available-height)"
              overflowY="auto"
              zIndex="popover"
              css={{
                '& [data-part=view-control]': {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                },
                '& svg': { boxSize: '1.25em', verticalAlign: 'middle' },
                '& table': { width: 'full', tableLayout: 'fixed', fontSize: 'sm' },
                '& th': { color: 'fg.secondary', fontWeight: 500, py: '1' },
                '& [data-part=table-cell-trigger]': {
                  display: 'grid',
                  placeItems: 'center',
                  minHeight: 'control',
                  borderRadius: 'control',
                  cursor: 'pointer',
                  _hover: { bg: 'bg.hover' },
                  _disabled: { color: 'fg.muted', cursor: 'default' },
                  _selected: { bg: 'brand.solid', color: 'brand.contrast' },
                  _focusVisible: { outline: '2px solid {colors.brand.focusRing}' },
                  '&[data-today]': { textDecoration: 'underline', fontWeight: 600 },
                },
              }}
            >
              <DatePicker.View view="day">
                <DatePicker.Header />
                <DatePicker.DayTable />
              </DatePicker.View>
              <DatePicker.View view="month">
                <DatePicker.Header />
                <DatePicker.MonthTable />
              </DatePicker.View>
              <DatePicker.View view="year">
                <DatePicker.Header />
                <DatePicker.YearTable />
              </DatePicker.View>
            </DatePicker.Content>
          </DatePicker.Positioner>
        </Portal>
      </DatePicker.Root>
    </Field.Root>
  );
}
