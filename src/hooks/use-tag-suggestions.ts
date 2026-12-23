import { createListCollection } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import type { TagUsage } from '../bindings';
import { metadata } from '../metadata/ipc';
export function useTagSuggestions(text: string) {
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
