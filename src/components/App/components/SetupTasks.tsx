import { Box, Flex, Heading, Text } from '@chakra-ui/react';
import { Button } from '@/components/Button';
import type { SetupService } from '@/utils/setup-preferences';

const labels = {
  faces: 'Face recognition',
  duplicates: 'Duplicates',
  backup: 'Backup setup',
  mobile: 'Mobile sync setup',
};

export function SetupTasks({
  pending,
  locked,
  onRemove,
  onOpen,
}: {
  locked: boolean;
  pending: SetupService[];
  onRemove: (service: SetupService) => void;
  onOpen: (page: 'People' | 'Backups' | 'Devices') => void;
}) {
  return (
    <Box mb="4">
      <Heading as="h2" unstyled mb="3">
        Library setup ({pending.length})
      </Heading>
      {pending.map((task) => {
        const page =
          task === 'backup' ? 'Backups' : task === 'mobile' ? 'Devices' : null;
        return (
          <Box
            key={task}
            as="section"
            aria-label={labels[task]}
            p="4"
            mb="3"
            border="1px solid {colors.border}"
            borderRadius="panel"
          >
            <Heading as="h3" fontSize="md">
              {labels[task]}
            </Heading>
            <Text fontSize="sm" color="fg.muted" my="2">
              {task === 'backup'
                ? 'Choose a snapshot profile and repository. Backup execution is disabled in this build.'
                : task === 'mobile'
                  ? 'Phone pairing and uploads aren’t supported in this build. You can review the saved address.'
                  : 'Queued until photos are indexed, folders are online and the scanner is available.'}
            </Text>
            <Flex gap="2" wrap="wrap">
              {page && (
                <Button disabled={locked} onClick={() => onOpen(page)}>
                  Open {page}
                </Button>
              )}
                <Button onClick={() => onRemove(task)}>
                  {page ? 'Dismiss reminder' : 'Cancel scan'}
                </Button>
            </Flex>
          </Box>
        );
      })}
    </Box>
  );
}
