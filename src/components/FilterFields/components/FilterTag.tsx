import {
  Combobox,
  createListCollection,
  Field,
  IconButton,
  Portal,
  TagsInput,
  Text,
} from '@chakra-ui/react';
import { X } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/components/AppIcon';
import type { TagUsage } from '../../../bindings';
import { metadata } from '../../../metadata/ipc';
import { focusRing } from '../../../theme/focus-ring';

function useTagSuggestions(text: string) {
  const [usage, setUsage] = useState<TagUsage[] | 'loading' | 'error' | null>(null);
  function load() {
    if (usage === 'loading' || Array.isArray(usage)) return;
    setUsage('loading');
    void metadata({ kind: 'tag_usage' }, 'tag_usage')
      .then(setUsage)
      .catch(() => setUsage('error'));
  }
  const collection = useMemo(() => {
    const search = text.trim().toLowerCase();
    const items: TagUsage[] = [];
    if (Array.isArray(usage)) {
      for (const tag of usage) {
        if (tag.label.toLowerCase().includes(search)) items.push(tag);
        if (items.length === 5) break;
      }
    }
    return createListCollection({
      items,
      itemToValue: (tag) => tag.label,
      itemToString: (tag) => tag.label,
    });
  }, [text, usage]);
  return { collection, load, failed: usage === 'error' };
}

export function FilterTag({
  value,
  readOnly,
  disabled,
  onChange,
}: {
  value: string;
  readOnly: boolean;
  disabled: boolean;
  onChange: (tag: string) => void;
}) {
  // The live query accepts one exact tag, including text still being typed.
  const [typed, setTyped] = useState('');
  const chip = typed === value ? '' : value;
  const inputValue = chip ? '' : value;
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const ids = { input: id + '-input', control: id + '-control', label: id + '-label' };
  const [open, setOpen] = useState(false);
  const { collection, load, failed } = useTagSuggestions(inputValue);
  const expanded = open && !chip && !readOnly && !disabled && collection.items.length > 0;
  function commit(tag: string) {
    setTyped('');
    setOpen(false);
    onChange(tag);
  }
  return (
    <Field.Root unstyled disabled={disabled} readOnly={readOnly} minW="0">
      <Combobox.Root
        ids={ids}
        collection={collection}
        disabled={disabled}
        readOnly={readOnly || Boolean(chip)}
        allowCustomValue
        openOnClick
        lazyMount
        unmountOnExit
        selectionBehavior="clear"
        positioning={{ sameWidth: true, strategy: 'fixed', hideWhenDetached: true }}
        value={[]}
        inputValue={inputValue}
        open={expanded}
        onOpenChange={({ open }) => setOpen(open)}
        onValueChange={({ value }) => {
          if (value[0]) commit(value[0]);
        }}
      >
        <TagsInput.Root
          ref={root}
          ids={ids}
          max={1}
          delimiter={'\n'}
          blurBehavior="add"
          disabled={disabled}
          readOnly={readOnly}
          value={chip ? [chip] : []}
          inputValue={inputValue}
          placeholder="Enter a tag"
          onValueChange={({ value }) => commit(value[0] ?? '')}
          display="grid"
          gap="2"
          gridTemplateColumns="minmax(0, 1fr)"
        >
          <TagsInput.Label>Tag</TagsInput.Label>
          <TagsInput.Control
            className="tag-editor"
            display="flex"
            alignItems="center"
            minH="control"
            p="1"
            bg="bg.input"
            border="1px solid {colors.border.control}"
            borderRadius="control"
            _focusWithin={focusRing}
          >
            {chip && (
              <TagsInput.Item index={0} value={chip} minW="0">
                <TagsInput.ItemPreview
                  display="flex"
                  alignItems="center"
                  borderRadius="control"
                  bg="bg.navigation"
                  _highlighted={{ bg: 'brand.solid', color: 'brand.contrast' }}
                  ps="2"
                  pe={readOnly ? '2' : '0'}
                  minH="2rem"
                >
                  <TagsInput.ItemText fontSize="sm" overflowWrap="anywhere">
                    <bdi>{chip}</bdi>
                  </TagsInput.ItemText>
                  {!readOnly && (
                    <TagsInput.ItemDeleteTrigger asChild>
                      <IconButton
                        type="button"
                        aria-label="Remove Tag filter"
                        boxSize="2rem"
                        minH="0"
                        flexShrink="0"
                        p="0"
                        bg="transparent"
                        color="inherit"
                        border="none"
                      >
                        <AppIcon icon={X} size={14} />
                      </IconButton>
                    </TagsInput.ItemDeleteTrigger>
                  )}
                </TagsInput.ItemPreview>
              </TagsInput.Item>
            )}
            <Combobox.Input asChild unstyled>
              <TagsInput.Input
                readOnly={readOnly || Boolean(chip)}
                onFocus={() => {
                  if (readOnly || disabled || chip) return;
                  load();
                  setOpen(true);
                }}
                onBlur={() => setOpen(false)}
                onKeyDownCapture={(event) => {
                  if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
                  // Handle Escape even before the popup's document listener is ready.
                  // Once closed, leave the native dialog's cancel action intact.
                  event.stopPropagation();
                  if (expanded) {
                    event.preventDefault();
                    setOpen(false);
                  }
                }}
                onChange={(event) => {
                  setTyped(event.currentTarget.value);
                  onChange(event.currentTarget.value);
                }}
                flex="1 1 0"
                bg="transparent"
                border="none"
                px={chip ? '0' : '2'}
                py="0"
                minH="0"
                fontSize="sm"
                _focusVisible={{ outline: 'none' }}
              />
            </Combobox.Input>
          </TagsInput.Control>
          {failed && !chip && (
            <Text role="status" fontSize="xs" color="fg.secondary" m="0">
              Tag suggestions are unavailable. You can still type a tag.
            </Text>
          )}
          <Portal container={root}>
            <Combobox.Positioner>
              <Combobox.Content
                maxH="var(--available-height)"
                overflowY="auto"
                bg="bg.panel"
                color="fg"
                border="1px solid {colors.border.control}"
                borderRadius="control"
                p="1"
                zIndex="popover"
              >
                {collection.items.map((tag) => (
                  <Combobox.Item
                    key={tag.label}
                    item={tag}
                    display="flex"
                    alignItems="center"
                    justifyContent="space-between"
                    gap="3"
                    px="3"
                    minH="control"
                    fontSize="sm"
                    cursor="pointer"
                    borderRadius="control"
                    _highlighted={{ bg: 'brand.selected' }}
                  >
                    <Combobox.ItemText overflowWrap="anywhere">
                      <bdi>{tag.label}</bdi>
                    </Combobox.ItemText>
                    <Text as="span" fontSize="xs" color="fg.secondary">
                      {tag.count.toLocaleString()}
                    </Text>
                  </Combobox.Item>
                ))}
              </Combobox.Content>
            </Combobox.Positioner>
          </Portal>
        </TagsInput.Root>
      </Combobox.Root>
    </Field.Root>
  );
}
