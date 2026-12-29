import { mobileOrigin, readSetup } from '@/utils/setup-preferences';
import { Box, Flex, Heading, Stack, Tabs, Text } from '@chakra-ui/react';
import { ChevronRight, Folder, HardDriveDownload, History, Smartphone } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import type { LibraryStatus } from '../../bindings';
import { folderDisplayPath } from '../../utils/folder-display-path';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import { SnapshotWorkflow } from '@/components/SnapshotWorkflow';
import { SyncScreen } from '@/components/SyncScreen';
import { useCatalogSwitchState } from '../../backup/catalogSwitchState';
import { CatalogSwitchStopped } from '@/components/CatalogSwitchStopped';

const ignoreActivity = () => {};
const actions = [
  {
    label: 'Backups',
    icon: HardDriveDownload,
    description: 'Review encrypted snapshot profiles and backup history.',
  },
  {
    label: 'Restore',
    icon: History,
    description: 'Find a saved version or review a retained catalog.',
  },
] as const;
const tabs = ['Overview', ...actions.map((action) => action.label)];

export function BackupScreen({
  startBackups = false,
  onHostname,
  onProfileSaved = ignoreActivity,
  page = 'Backup',
  status,
  catalogId = null,
  jobsControl,
}: {
  startBackups?: boolean;
  onHostname?: () => void;
  onProfileSaved?: () => void;
  page?: 'Backup' | 'Folder Sync' | 'Devices';
  status: LibraryStatus;
  catalogId?: string | null;
  jobsControl?: ReactNode;
}) {
  const stopped = useCatalogSwitchState();
  const [tab, setTab] = useState(startBackups ? 'Backups' : 'Overview');
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const address = page === 'Devices' ? readSetup(catalogId).mobile : null;
  if (stopped) return <CatalogSwitchStopped state={stopped} />;
  return (
    <Flex className="backup-page" direction="column" minH="0" h="full">
      <PageHeader>
        <Flex
          as="header"
          className="toolbar"
          bg="bg.toolbar"
          borderBottom="1px solid {colors.border}"
        >
          <Heading as="h1">{page}</Heading>
          {jobsControl}
        </Flex>
      </PageHeader>
      {page === 'Devices' ? (
        <Box overflow="auto" p={{ base: '4', md: '6' }}>
          <Flex gap="3" align="start">
            <AppIcon icon={Smartphone} size={24} />
            <Box maxW="65ch" minW="0" flex="1">
              <Heading as="h2" fontSize="lg" mb="1">
                {address ? 'Mobile backup' : 'Add a hostname for mobile backup'}
              </Heading>
              <Text color="fg.muted" overflowWrap="anywhere">
                {address
                  ? `Saved address: ${mobileOrigin(address)}`
                  : 'Your phone needs a hostname to find this computer. Add one in Settings before setting up mobile backup.'}
              </Text>
              <Text color="fg.muted" my="3">
                {address?.port === '80' && 'Mobile backup requires HTTPS. '}
                Phone pairing and uploads aren’t supported in this build.
              </Text>
              <Button className="primary" disabled={!onHostname} onClick={onHostname}>
                {address ? 'Edit hostname' : 'Add hostname'}
              </Button>
            </Box>
          </Flex>
        </Box>
      ) : page === 'Folder Sync' ? (
        <SyncScreen status={status} />
      ) : (
        <Tabs.Root
          value={tab}
          onValueChange={({ value }) => setTab(value)}
          activationMode="manual"
          lazyMount
          unmountOnExit
          display="flex"
          flexDirection="column"
          flex="1"
          minH="0"
        >
          <Tabs.List
            aria-label="Backup and restore"
            flexShrink="0"
            overflowX="auto"
            px="2"
            borderBottom="1px solid {colors.border.control}"
          >
            {tabs.map((label) => (
              <Tabs.Trigger
                key={label}
                value={label}
                ref={(node) => {
                  if (node) triggers.current.set(label, node);
                  else triggers.current.delete(label);
                }}
                flexShrink="0"
                bg="transparent"
                border="0"
                borderRadius="0"
                borderBottom="2px solid transparent"
                _focusVisible={{ outlineOffset: '-3px' }}
                px={{ base: '3', md: '4' }}
                py="3"
                color="fg.muted"
                _selected={{ color: 'fg', borderBottomColor: 'fg', fontWeight: 'semibold' }}
              >
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="Overview" overflow="auto" p={{ base: '4', md: '6' }}>
            <Stack gap="6" maxW="72ch">
              <Box>
                <Heading as="h2" fontSize="lg" mb="1">
                  Library locations
                </Heading>
                <Text fontSize="sm" color="fg.muted" mt="1" mb="3">
                  An online folder is available to Stillharbour. It may still need a backup.
                </Text>
                {status.roots.length === 0 && <Text>No library locations added.</Text>}
                {status.roots.map((root) => (
                  <Flex
                    key={root.id}
                    gap="3"
                    align="center"
                    py="3"
                    px="2"
                    borderBottom="1px solid {colors.border}"
                  >
                    <AppIcon icon={Folder} />
                    <Box flex="1" minW="0" overflowWrap="anywhere">
                      <Text m="0" fontWeight="medium">
                        {root.label}
                      </Text>
                      <Text m="0" fontSize="sm" color="fg.muted">
                        {folderDisplayPath(root.displayPath)}
                      </Text>
                    </Box>
                    <Text m="0" fontSize="sm" textTransform="capitalize">
                      {root.availability.replaceAll('_', ' ')}
                    </Text>
                  </Flex>
                ))}
              </Box>
              <Box>
                <Heading as="h2" fontSize="lg" mb="2">
                  Manage copies
                </Heading>
                {actions.map(({ label, icon, description }) => (
                  <Button
                    key={label}
                    bg="transparent"
                    w="full"
                    h="auto"
                    py="3"
                    px="2"
                    gap="3"
                    textAlign="start"
                    whiteSpace="normal"
                    onClick={() => {
                      setTab(label);
                      triggers.current.get(label)?.focus();
                    }}
                  >
                    <AppIcon icon={icon} />
                    <Box as="span" flex="1">
                      {label}
                      <Text
                        as="span"
                        display="block"
                        color="fg.muted"
                        fontSize="sm"
                        fontWeight="normal"
                      >
                        {description}
                      </Text>
                    </Box>
                    <AppIcon icon={ChevronRight} />
                  </Button>
                ))}
              </Box>
            </Stack>
          </Tabs.Content>
          {actions.map(({ label }) => (
            <Tabs.Content
              key={label}
              value={label}
              p="0"
              minH="0"
              flex="1"
              display={tab === label ? 'flex' : 'none'}
              flexDirection="column"
            >
              {tab === label && (
                <SnapshotWorkflow
                  restoreOnly={label === 'Restore'}
                  onProfileSaved={onProfileSaved}
                  catalogId={catalogId}
                  status={status}
                  onActivityChange={ignoreActivity}
                />
              )}
            </Tabs.Content>
          ))}
        </Tabs.Root>
      )}
    </Flex>
  );
}
