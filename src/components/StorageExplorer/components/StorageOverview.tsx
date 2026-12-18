import { Box, Field, Heading, Text, chakra } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import type { InspectionFinding, InspectionVolume, LibraryRoot } from '../../../bindings';
import { displayBytes } from '../../../inspection/format';
import { Button } from '@/components/Button';
import { NativeSelect } from '@/components/NativeSelect';
import {
  categoryColors,
  percentage,
  proportionalWidth,
  storageBreakdown,
  type Category,
} from '../model';

function driveName(volume: InspectionVolume, roots: LibraryRoot[]) {
  return volume.rootIds
    .map((id) => roots.find((root) => root.id === id)?.label ?? 'Previously registered library')
    .join(', ');
}

export function StorageOverview({
  volumes,
  roots,
  folderRootId,
  files,
  complete,
  selected,
  onSelect,
}: {
  volumes: InspectionVolume[];
  roots: LibraryRoot[];
  folderRootId: string | undefined;
  files: InspectionFinding[];
  complete: boolean;
  selected: string;
  onSelect: (category: string) => void;
}) {
  const [driveId, setDriveId] = useState('');
  const folderDrive = folderRootId && volumes.find((item) => item.rootIds.includes(folderRootId));
  const volume = folderDrive || volumes.find((item) => item.id === driveId) || volumes[0];
  const breakdown = useMemo(() => storageBreakdown(volume, files), [volume, files]);
  const { drive, total, overcount } = breakdown;
  const partial = !volume?.fileTypes && !complete;
  return (
    <chakra.section className="storage-overview" aria-label="Storage overview">
      <Box className="storage-capacity">
        <Box className="storage-overview-heading">
          {volumes.length > 1 && !folderDrive ? (
            <Field.Root w="auto" maxW="100%">
              <NativeSelect
                aria-label="Drive by library"
                value={volume?.id}
                onChange={(event) => setDriveId(event.target.value)}
              >
                {volumes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {driveName(item, roots)}
                  </option>
                ))}
              </NativeSelect>
            </Field.Root>
          ) : (
            <Heading as="h2" unstyled>
              {volume ? driveName(volume, roots) : 'Selected libraries'}
            </Heading>
          )}
          <Text as="span" color="fg.secondary">
            {drive
              ? `${displayBytes(drive.used)} of ${displayBytes(total)} used`
              : `${displayBytes(total)} in scanned files · Drive usage unavailable`}
          </Text>
        </Box>
        <FileTypeBar breakdown={breakdown} selected={selected} onSelect={onSelect} />
        {partial && (
          <Text className="storage-note">File types cover loaded observations only.</Text>
        )}
        {overcount && (
          <Text className="storage-note">
            Reported allocation exceeds used space. Only total usage and availability are shown.
          </Text>
        )}
      </Box>
    </chakra.section>
  );
}

function FileTypeBar({
  breakdown,
  selected,
  onSelect,
}: {
  breakdown: ReturnType<typeof storageBreakdown>;
  selected: string;
  onSelect: (category: string) => void;
}) {
  const { drive, total, segments } = breakdown;
  const remainder = drive
    ? [
        { label: 'Other used space', bytes: drive.other, color: 'neutral.400' },
        { label: 'Available', bytes: drive.free, color: 'border' },
      ]
    : [];
  function toggle(category: Category) {
    onSelect(selected === category ? '' : category);
  }

  return (
    <>
      <Box
        className="storage-bar"
        role="group"
        aria-label={drive ? 'Drive capacity by file type' : 'Logical size by file type'}
      >
        {segments.map(({ category, bytes, files: count }) =>
          bytes && bytes !== '0' ? (
            <Button
              type="button"
              key={category}
              aria-label={`${category}: ${displayBytes(bytes)}, ${percentage(bytes, total)}, ${count} ${count === 1 ? 'file' : 'files'}`}
              aria-pressed={selected === category}
              style={{
                width: proportionalWidth(bytes, total),
                background: categoryColors[category],
              }}
              title={`${category} · ${displayBytes(bytes)} · ${percentage(bytes, total)}`}
              onClick={() => toggle(category)}
            />
          ) : null,
        )}
        {remainder.map(({ label, bytes, color }) =>
          bytes !== '0' ? (
            <Box
              as="span"
              key={label}
              bg={color}
              style={{ width: proportionalWidth(bytes, total) }}
              title={`${label} · ${displayBytes(bytes)} · ${percentage(bytes, total)}`}
            />
          ) : null,
        )}
      </Box>
      <Box className="storage-key" role="group" aria-label="File-type legend">
        {segments.map(({ category, bytes, logicalBytes }) => (
          <Button
            type="button"
            key={category}
            aria-pressed={selected === category}
            onClick={() => toggle(category)}
          >
            <Box as="i" style={{ background: categoryColors[category] }} />
            {category}
            <Text as="span">
              {displayBytes(bytes ?? logicalBytes)}
              {bytes === null && ' logical'}
            </Text>
          </Button>
        ))}
        {remainder.map(({ label, bytes, color }) => (
          <Box as="span" key={label}>
            <Box as="i" bg={color} />
            {label}
            <Text as="span">{displayBytes(bytes)}</Text>
          </Box>
        ))}
      </Box>
    </>
  );
}
