import { LibraryFolder } from '@/components/LibraryLocation';
import { Box, Heading, List, Text, chakra } from '@chakra-ui/react';
import type { LibraryStatus } from '../../../bindings';
import { Button } from '@/components/Button';
import { LibraryFolderLink } from '@/components/LibraryFolderLink';

export function LibraryLocations({
  onImportLibrary,
  importedId,
  needsLibrary = false,
  status,
  busy,
  onAddFolder,
  onRelink,
  onRemove,
  onError,
}: {
  onImportLibrary: (() => void) | undefined;
  importedId: string | null | undefined;
  needsLibrary?: boolean;
  status: LibraryStatus | null;
  busy: boolean;
  onAddFolder: () => void;
  onRelink: (id: string) => Promise<void>;
  onRemove: (id: string, opener: HTMLButtonElement) => void;
  onError: (error: unknown) => void;
}) {
  return (
    <chakra.section
      className="settings-section"
      css={{
        containerType: 'inline-size',
        padding: '32px 0',
        borderBottom: '1px solid {colors.border}',
        '& h2': {
          fontSize: '16px',
          fontWeight: '600',
          letterSpacing: '-0.01em',
          margin: '0 0 8px',
        },
        '& h3': { fontSize: '14px', margin: '0 0 8px', overflowWrap: 'anywhere' },
        '& > .help': { maxWidth: '72ch' },
        '& .view-switch': { margin: '16px 0', flexWrap: 'wrap', gap: '8px' },
        '& .view-switch > button': { fontSize: '13px !important' },
        '& .thumbnail-control': { fontSize: '13px' },
        '& .scan-options': { marginTop: '20px' },
      }}
      aria-labelledby="library-locations-title"
    >
      <Box
        className="settings-section-heading"
        css={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: '16px',
          alignItems: 'start',
          '@container (max-width: 640px)': { flexWrap: 'wrap' },
        }}
      >
        <Box>
          <Heading as="h2" unstyled id="library-locations-title">
            Library locations
          </Heading>
          <Text
            className="help"
            css={{
              fontSize: '13px',
              color: '{colors.fg.muted}',
              lineHeight: '20px',
              margin: '8px 0',
            }}
          >
            {needsLibrary
              ? 'Choose an empty local folder or import an existing Stillharbour library.'
              : 'Photo folders indexed in place. Your photos stay where they are.'}
          </Text>
        </Box>
        <Box display="flex" gap="2" flexWrap="wrap">
          {onImportLibrary && (
            <Button disabled={busy || !status} onClick={onImportLibrary}>
              Import existing library
            </Button>
          )}
          <Button disabled={busy || !status} onClick={onAddFolder}>
            {needsLibrary ? 'Choose an empty folder' : 'Import photo folder'}
          </Button>
        </Box>
      </Box>
      {!status ? (
        <Text role="status">Connecting to your libraries…</Text>
      ) : !status.roots.length ? (
        <Text color="fg.muted" fontSize="sm" my="2">
          No photo folders added yet.
        </Text>
      ) : (
        <>
          <List.Root
            unstyled
            className="settings-libraries"
            css={{
              padding: '0',
              margin: '24px 0 16px',
              listStyle: 'none',
              display: 'grid',
              gap: '3',
              '& li': {
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                gap: '16px',
                p: '5',
                borderRadius: 'panel',
                alignItems: 'start',
              },
              '@container (max-width: 640px)': {
                '& li': { gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' },
              },
            }}
          >
            {status.roots.map((root) => (
              <List.Item
                unstyled
                key={root.id}
                bg={root.isBase ? 'accent.subtle' : 'lavender.subtle'}
              >
                <Box
                  minW={0}
                  display="grid"
                  gridTemplateColumns="auto minmax(0,1fr)"
                  gap="3"
                  css={{ '& > svg': { w: '3rem' } }}
                >
                  <LibraryFolder archive={!root.isBase} empty={root.availability !== 'online'} />
                  <Box minW={0} overflowWrap="anywhere">
                    <Heading as="h3" unstyled>
                      <bdi>{root.label}</bdi>
                    </Heading>
                    <LibraryFolderLink root={root} busy={busy} onError={onError} />
                    {importedId === root.id && (
                      <Text role="status" fontSize="sm" mt="2">
                        Library added. Use Scan settings below to index its photos.
                      </Text>
                    )}
                    <Text
                      className="help"
                      css={{
                        fontSize: '13px',
                        color: '{colors.fg.muted}',
                        lineHeight: '20px',
                        margin: '8px 0',
                      }}
                    >
                      {root.availability.replaceAll('_', ' ')} · {root.fileCount.toLocaleString()}{' '}
                      indexed · {root.mode === 'managed' ? 'Managed' : 'Read only'}
                    </Text>
                  </Box>
                </Box>
                <Box
                  className="settings-library-actions"
                  css={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'start',
                    alignContent: 'start',
                    gap: '8px',
                    maxWidth: '21rem',
                  }}
                >
                  <Button
                    bg="bg.canvas"
                    color="brand.solid"
                    disabled={busy || root.availability === 'scanning'}
                    onClick={() => void onRelink(root.id)}
                    aria-label={`Change location for ${root.label}`}
                  >
                    Change location
                  </Button>
                  <Button
                    type="button"
                    aria-describedby={`remove-warning-${root.id}`}
                    className="destructive"
                    css={{ 'button&:not(.primary)': { color: '{colors.fg.secondary}' } }}
                    disabled={busy}
                    onClick={(event) => {
                      onRemove(root.id, event.currentTarget);
                    }}
                    aria-label={`Remove library ${root.label}`}
                  >
                    Remove library
                  </Button>
                  <Text
                    id={`remove-warning-${root.id}`}
                    fontSize="sm"
                    color="fg.secondary"
                    maxW="72ch"
                  >
                    Opening the removal review stops this library’s jobs, even if you cancel.
                  </Text>
                </Box>
              </List.Item>
            ))}
          </List.Root>
          <Text
            className="help"
            css={{
              fontSize: '13px',
              color: '{colors.fg.muted}',
              lineHeight: '20px',
              margin: '8px 0',
            }}
          >
            Use Change location to reconnect a moved folder. Stillharbour checks its identity before
            updating the index. Use Import photo folder to add a different folder.
          </Text>
        </>
      )}
    </chakra.section>
  );
}
