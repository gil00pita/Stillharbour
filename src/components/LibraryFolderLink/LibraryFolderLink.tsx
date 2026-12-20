import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { AppIcon } from '@/components/AppIcon';
import { Button } from '@/components/Button';
import type { LibraryRoot } from '../../bindings';
import { library } from '../../ipc';
import { folderDisplayPath } from '../../utils/folder-display-path';

export function LibraryFolderLink({
  root,
  busy,
  onError,
}: {
  root: Pick<LibraryRoot, 'id' | 'displayPath'>;
  busy: boolean;
  onError: (error: unknown) => void;
}) {
  const [opening, setOpening] = useState(false);
  const action = navigator.userAgent.includes('Macintosh')
    ? 'Open in Finder'
    : 'Open in File Explorer';

  async function open() {
    if (opening || busy) return;
    setOpening(true);
    try {
      const reply = await library({ kind: 'open_library_folder', root_id: root.id });
      if (reply.kind !== 'done')
        throw new Error('Couldn’t confirm that the folder opened. Try again.');
    } catch (error) {
      onError(error);
    } finally {
      setOpening(false);
    }
  }

  return (
    <Button
      type="button"
      role="link"
      className="path"
      title={action}
      disabled={busy || opening}
      aria-busy={opening}
      onClick={() => void open()}
      unstyled
      display="inline-flex"
      alignItems="center"
      gap="1.5"
      maxW="100%"
      minH="6"
      p="0"
      border="0"
      bg="transparent"
      cursor="pointer"
      font="inherit"
      fontSize="sm"
      color="fg.secondary"
      lineHeight="control"
      textAlign="start"
      whiteSpace="pre-wrap"
      overflowWrap="anywhere"
      css={{
        '& bdi': { textDecoration: 'underline', textUnderlineOffset: '0.2em' },
        '& svg': { flexShrink: 0 },
      }}
      _hover={{ color: 'fg' }}
      _disabled={{ cursor: 'default' }}
    >
      <bdi>{folderDisplayPath(root.displayPath)}</bdi>
      <AppIcon icon={ExternalLink} size={14} />
    </Button>
  );
}
