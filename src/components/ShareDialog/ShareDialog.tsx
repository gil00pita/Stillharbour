import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Box,
  chakra,
  Dialog,
  Field,
  Flex,
  Grid,
  Image,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { readSetup } from '@/utils/setup-preferences';
import type { ShareDraft, SharedLink, ShareSource } from '../../bindings';
import { errorMessage, library, libraryData } from '../../ipc';

function warningKey(catalogId: string) {
  return 'stillharbour.sharing.warning.v1.' + catalogId;
}
function needsWarning(catalogId: string | null) {
  try {
    return !catalogId || localStorage.getItem(warningKey(catalogId)) !== 'dismissed';
  } catch {
    return true;
  }
}

function Panel({
  title,
  children,
  onClose,
  busy = false,
  action,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  action?: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      // The exiting viewer menu can request dismissal of its newly opened child layer.
      onRequestDismiss={(event) => event.preventDefault()}
      placement="center"
      scrollBehavior="inside"
      size="md"
      onOpenChange={({ open }) => {
        if (!open && !busy) onClose();
      }}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxH="90dvh" mx="4">
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="4">{children}</Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Button type="button" disabled={busy} onClick={onClose}>
                {action ? 'Cancel' : 'Close'}
              </Button>
              {action}
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

function Option({
  label,
  value,
  change,
  disabled = false,
}: {
  label: string;
  value: boolean;
  change: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Field.Root id={id} disabled={disabled}>
      <Field.Label htmlFor={id} cursor="pointer" gap="2">
        <chakra.input
          id={id}
          type="checkbox"
          boxSize="4"
          disabled={disabled}
          checked={value}
          onChange={(e) => change(e.target.checked)}
        />
        {label}
      </Field.Label>
    </Field.Root>
  );
}

export function ShareDialog({
  catalogId,
  source,
  onClose,
}: {
  catalogId: string | null;
  source: ShareSource;
  onClose: () => void;
}) {
  const [warning, setWarning] = useState(() => needsWarning(catalogId));
  const [remember, setRemember] = useState(false);
  const [scope] = useState(source);
  function proceed() {
    if (remember && catalogId) {
      try {
        localStorage.setItem(warningKey(catalogId), 'dismissed');
      } catch {
        /* Show the warning again next time if preferences are unavailable. */
      }
    }
    setWarning(false);
  }

  if (warning)
    return (
      <Panel
        title="Before you share"
        onClose={onClose}
        action={
          <Button type="button" className="primary" onClick={proceed}>
            Continue
          </Button>
        }
      >
        <Text>
          Anyone with the link and any required passcode can view and forward it. People can save
          photos or take screenshots. Revoking the link can’t remove copies they already have.
        </Text>
        <Text>
          This computer hosts the gallery. Keep it awake, online and running Stillharbour. Closing
          the app ends all shared links.
        </Text>
        {catalogId && <Option label="Don’t show again" value={remember} change={setRemember} />}
      </Panel>
    );
  return <ShareReview catalogId={catalogId} scope={scope} onClose={onClose} />;
}

function ReviewedPhotos({ draft }: { draft: ShareDraft }) {
  return (
    <>
      <Text>
        {draft.previews.length === 1 ? '1 photo' : draft.previews.length + ' photos'} · Only these
        previews will be shared. Later changes stay private.
      </Text>
      <Grid
        templateColumns="repeat(auto-fill, minmax(5rem, 1fr))"
        gap="2"
        maxH="52"
        overflowY="auto"
      >
        {draft.previews.map((data, index) => (
          <Image
            key={draft.id + '-' + index}
            src={'data:image/jpeg;base64,' + data}
            alt={'Photo ' + (index + 1)}
            w="full"
            aspectRatio="1"
            objectFit="contain"
            bg="bg.muted"
            borderRadius="md"
          />
        ))}
      </Grid>
      <Text fontSize="sm" color="fg.muted">
        No originals, filenames, GPS or camera details. Links end when Stillharbour closes or the
        time limit is reached.
      </Text>
    </>
  );
}

function HostStatus({ origin, ready }: { origin: string | null; ready: boolean }) {
  return (
    <Box bg="bg.subtle" p="3" borderRadius="md" overflowWrap="anywhere">
      {!origin
        ? 'Save a hostname and port in Utilities → Devices to set up sharing.'
        : ready
          ? 'Desktop host · ' + origin
          : 'Hosting is off. Configure the desktop HTTPS proxy and set STILLHARBOUR_SHARING_ORIGIN to ' +
            origin +
            ' before starting Stillharbour.'}
    </Box>
  );
}

function ShareReview({
  catalogId,
  scope,
  onClose,
}: {
  catalogId: string | null;
  scope: ShareSource;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(scope.kind === 'photo' ? 'Shared photo' : 'Shared photos');
  const [days, setDays] = useState('7');
  const [protectedLink, setProtected] = useState(false);
  const [draft, setDraft] = useState<ShareDraft | null>(null);
  const [link, setLink] = useState<SharedLink | null>(null);
  const [busy, setBusy] = useState(false);
  const publishing = useRef(false);
  const [error, setError] = useState('');
  const address = readSetup(catalogId).mobile;
  const origin = address ? 'https://' + address.hostname.toLowerCase() + ':' + address.port : null;

  useEffect(() => {
    let current = true;
    let id: string | undefined;
    function discard(value: string) {
      void library({ kind: 'share_discard', id: value }).catch(() => {
        /* Draft authority expires independently. */
      });
    }
    void Promise.resolve().then(async () => {
      if (!current) return;
      try {
        const result = await libraryData({ kind: 'share_prepare', source: scope }, 'share_draft');
        if (!current) return discard(result.id);
        id = result.id;
        setDraft(result);
      } catch (e) {
        if (current) setError(errorMessage(e));
      }
    });
    return () => {
      current = false;
      if (id) discard(id);
    };
  }, [scope]);

  async function publish() {
    if (!origin || draft?.origin !== origin || publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setError('');
    try {
      setLink(
        await libraryData(
          {
            kind: 'share_publish',
            id: draft.id,
            origin,
            title: title.trim(),
            days: Number(days),
            protected: protectedLink,
          },
          'shared_link',
        ),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  }

  if (link)
    return (
      <Panel title="Shared link" onClose={onClose}>
        <LinkInfo link={link} />
        <Text>
          Check the link on the recipient’s network before sending it. Manage links in Utilities →
          Devices.
        </Text>
      </Panel>
    );
  const ready = Boolean(origin && draft?.origin === origin);
  return (
    <Panel
      title={scope.kind === 'album' ? 'Share album' : 'Share photos'}
      onClose={onClose}
      busy={busy}
      action={
        <Button
          type="button"
          className="primary"
          disabled={!ready || busy || !title.trim()}
          onClick={() => void publish()}
        >
          {busy ? 'Creating…' : 'Create link'}
        </Button>
      }
    >
      {!draft && !error && <Text role="status">Preparing previews…</Text>}
      {draft && (
        <>
          <ReviewedPhotos draft={draft} />
          <Field.Root required>
            <Field.Label>Gallery title</Field.Label>
            <Input
              disabled={busy}
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field.Root>
          <Field.Root>
            <Field.Label>Link expires after</Field.Label>
            <NativeSelect disabled={busy} value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="1">24 hours</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
            </NativeSelect>
          </Field.Root>
          <Option
            label="Require a generated passcode"
            disabled={busy}
            value={protectedLink}
            change={setProtected}
          />
          <HostStatus origin={origin} ready={ready} />
        </>
      )}
      {error && (
        <Text role="alert" color="fg.error">
          {error}
        </Text>
      )}
    </Panel>
  );
}

function LinkInfo({ link }: { link: SharedLink }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setMessage('Link copied.');
    } catch {
      setMessage('Select the address and copy it manually.');
    }
  }
  return (
    <Stack gap="2">
      <Text fontWeight="medium" overflowWrap="anywhere">
        {link.title}
      </Text>
      <Text fontSize="sm">
        {link.count === 1 ? '1 photo' : link.count + ' photos'} · Expires by{' '}
        {new Date(Number(link.expires)).toLocaleString()}
      </Text>
      <Field.Root>
        <Field.Label>Gallery address</Field.Label>
        <Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
      </Field.Root>
      {link.passcode && (
        <Text>
          Send the passcode separately. <strong>{link.passcode}</strong>
        </Text>
      )}
      <Flex gap="2" align="center" wrap="wrap">
        <Button type="button" onClick={() => void copy()}>
          Copy link
        </Button>
        {message && <Text role="status">{message}</Text>}
      </Flex>
    </Stack>
  );
}

export function SharedLinks({ catalogId }: { catalogId: string | null }) {
  const [links, setLinks] = useState<SharedLink[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => !needsWarning(catalogId));
  async function refresh(id?: string) {
    setBusy(true);
    setError('');
    try {
      setLinks(
        await libraryData(
          id ? { kind: 'share_revoke', id } : { kind: 'share_list' },
          'shared_links',
        ),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack gap="3" align="start" mt="6">
      <Text fontWeight="medium">Desktop sharing</Text>
      <Text>
        Shared galleries use this address through a local HTTPS proxy. Changing or forgetting the
        address doesn’t revoke existing links.
      </Text>
      <Button type="button" disabled={busy} onClick={() => void refresh()}>
        Shared links
      </Button>
      {catalogId && hidden && (
        <Button
          type="button"
          onClick={() => {
            try {
              localStorage.removeItem(warningKey(catalogId));
              setHidden(false);
            } catch {
              setError('Could not restore sharing warnings.');
            }
          }}
        >
          Show sharing warning again
        </Button>
      )}
      {error && links === null && <Text role="alert">{error}</Text>}
      {links && (
        <Panel
          title="Shared links"
          busy={busy}
          onClose={() => {
            setLinks(null);
            setError('');
          }}
        >
          {links.length === 0 && <Text>No active links on this computer.</Text>}
          {links.map((link) => (
            <Stack key={link.id} gap="3" pb="4" borderBottomWidth="1px">
              <LinkInfo link={link} />
              <Button type="button" disabled={busy} onClick={() => void refresh(link.id)}>
                Revoke link
              </Button>
            </Stack>
          ))}
          {error && <Text role="alert">{error}</Text>}
        </Panel>
      )}
    </Stack>
  );
}
