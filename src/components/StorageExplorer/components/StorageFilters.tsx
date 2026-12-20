import { Stack, Text } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import type { InspectionFinding } from '../../../bindings';
import { displayBytes } from '../../../inspection/format';
import { FilterSidebar } from '@/components/FilterSidebar';
import { InspectionChoiceCards } from '@/components/InspectionChoiceCards';
import {
  ageColors,
  cameraOf,
  categories,
  emptyFilters,
  type CameraRecords,
  type Filters,
} from '../model';

function cameraChoices(files: InspectionFinding[], cameras: CameraRecords) {
  const totals = new Map<string, { files: number; bytes: bigint }>();
  const names = new Set<string>();
  function add(label: string, file: InspectionFinding) {
    const group = totals.get(label) ?? { files: 0, bytes: 0n };
    group.files++;
    group.bytes += BigInt(file.bytes);
    totals.set(label, group);
  }
  for (const file of files) {
    const name = cameraOf(file, cameras);
    add('', file);
    add(name, file);
    if (name !== 'Unknown camera' && name !== 'Not camera media' && name !== 'Known camera') {
      names.add(name);
      add('Known camera', file);
    }
  }
  return ['', 'Known camera', 'Unknown camera', 'Not camera media', ...[...names].sort()].map(
    (value) => {
      const { files, bytes } = totals.get(value) ?? { files: 0, bytes: 0n };
      return {
        value,
        label: value || 'All cameras',
        description: `${files} ${files === 1 ? 'file' : 'files'} · ${displayBytes(String(bytes))}`,
      };
    },
  );
}

const fileTypes = [
  { value: '', label: 'All file types' },
  ...categories.map((label) => ({ value: label, label })),
];
const ages = [
  { value: '', label: 'Any modified date' },
  ...Object.keys(ageColors).map((label) => ({ value: label, label })),
];
const sizes = ['', '1000000', '100000000', '1000000000', '5000000000', '10000000000'].map(
  (value) => ({
    value,
    label: value ? displayBytes(value) : 'Any size',
  }),
);

export function StorageFilters({
  filters,
  files,
  cameras,
  onClose,
  onApply,
}: {
  filters: Filters;
  files: InspectionFinding[];
  cameras: CameraRecords;
  onClose: () => void;
  onApply: (filters: Filters) => void;
}) {
  const [draft, setDraft] = useState(filters);
  const cameraOptions = useMemo(() => cameraChoices(files, cameras), [files, cameras]);
  return (
    <FilterSidebar
      id="storage-filter-panel"
      onClose={onClose}
      onReset={() => setDraft(emptyFilters)}
      onApply={() => {
        if (draft !== filters) onApply(draft);
      }}
    >
      <Stack
        gap="5"
        css={{
          overflowWrap: 'anywhere',
          '& .inspection-choice-group .inspection-choice-grid': {
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 138px), 1fr))',
          },
          '& .inspection-choice-card > div': { height: 'full' },
        }}
      >
        {draft.search && (
          <Text color="fg.muted" fontSize="sm" m="0">
            Searching for “{draft.search}”
          </Text>
        )}
        <InspectionChoiceCards
          presentation="inline"
          label="File type"
          choices={fileTypes}
          value={draft.category}
          onChange={(category) => setDraft((previous) => ({ ...previous, category }))}
        />
        <InspectionChoiceCards
          presentation="inline"
          label="Camera"
          choices={cameraOptions}
          value={draft.camera}
          onChange={(camera) => setDraft((previous) => ({ ...previous, camera }))}
        />
        <InspectionChoiceCards
          presentation="inline"
          label="Age · last modified"
          choices={ages}
          value={draft.age}
          onChange={(age) => setDraft((previous) => ({ ...previous, age }))}
        />
        <InspectionChoiceCards
          presentation="inline"
          label="Minimum size"
          choices={sizes}
          value={draft.minimum}
          onChange={(minimum) => setDraft((previous) => ({ ...previous, minimum }))}
        />
      </Stack>
    </FilterSidebar>
  );
}
