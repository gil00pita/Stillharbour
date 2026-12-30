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
import { DurationInput } from '@/components/DurationInput';
import { Input } from '@/components/Input';
import { NativeSelect } from '@/components/NativeSelect';
import { durationMs, type DurationUnit } from '@/utils/duration-ms';
import {
  DEFAULT_LOCAL_PORT,
  mobileOrigin,
  proxyTarget,
  readSetup,
  type MobileAddress,
} from '@/utils/setup-preferences';
import type { GuestUpload, ShareDraft, SharedLink, ShareSource } from '../../bindings';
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
      closeOnInteractOutside={false}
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
          <Dialog.Content
            maxH="90dvh"
            mx="4"
            maxW="2xl"
            display="flex"
            flexDirection="column"
            overflow="hidden"
            css={{ '& p': { marginBlock: 0 } }}
          >
            <Dialog.Header flexShrink="0">
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body overflowY="auto" minH="0">
              <Stack gap="4" pb="2">
                {children}
              </Stack>
            </Dialog.Body>
            <Dialog.Footer flexShrink="0" borderTopWidth="1px">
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
      <Field.Label
        htmlFor={id}
        cursor="pointer"
        gap="2"
        display="flex"
        flexDirection="row"
        alignItems="center"
        fontSize="sm"
        minH="6"
      >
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

function HostStatus({ address, ready }: { address: MobileAddress | null; ready: boolean }) {
  const origin = address ? mobileOrigin(address) : null;
  return (
    <Box bg="bg.subtle" p="3" borderRadius="md" overflowWrap="anywhere">
      {!origin
        ? 'Save a hostname and port in Settings → Hostname to set up sharing.'
        : origin.startsWith('http://')
          ? 'Photo sharing requires HTTPS. Choose HTTPS or a secure custom port in Settings → Hostname.'
          : ready
            ? 'Desktop host · ' + origin
            : 'The saved address changed. Reopen sharing to review the current address.'}
      {address && address.port !== '80' && (
        <>
          <Text m="0" mt="1" fontSize="sm" color="fg.muted">
            Local proxy target · {proxyTarget(address)}
          </Text>
          <Text m="0" mt="1" fontSize="sm" color="fg.muted">
            Forward /s/* to this address over your HTTPS proxy. Keep the full path and Host header.
          </Text>
        </>
      )}
    </Box>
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

  const [title, setTitle] = useState(scope.kind === 'photo' ? 'Shared photo' : 'Shared photos');
  const [days, setDays] = useState('7');
  const [protectedLink, setProtected] = useState(false);
  const [password, setPassword] = useState('');
  const [custom, setCustom] = useState(false);
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('12');
  const [unit, setUnit] = useState<DurationUnit>('hours');
  const duration = days === 'custom' ? durationMs(amount, unit) : null;
  const invalidDuration = days === 'custom' && duration === null;
  const [download, setDownload] = useState(false);
  const [upload, setUpload] = useState(false);
  const expiry = days === 'date' ? new Date(date + 'T23:59:59.999').getTime() : null;
  const [reviewedAt] = useState(Date.now);
  const invalidDate =
    expiry !== null &&
    (!Number.isFinite(expiry) || expiry <= reviewedAt || expiry > reviewedAt + 366 * 86400000);
  const invalidPassword =
    custom &&
    (Array.from(password).length < 8 ||
      !password.trim() ||
      new TextEncoder().encode(password).length > 128);
  const [draft, setDraft] = useState<ShareDraft | null>(null);
  const [link, setLink] = useState<SharedLink | null>(null);
  const [busy, setBusy] = useState(false);
  const publishing = useRef(false);
  const [error, setError] = useState('');
  const address = readSetup(catalogId).mobile;
  const origin = address ? mobileOrigin(address) : null;
  const ready = Boolean(origin?.startsWith('https://') && draft?.origin === origin);

  useEffect(() => {
    if (warning) return;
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
        const result = await libraryData(
          {
            kind: 'share_prepare',
            source: scope,
            origin: origin?.startsWith('https://') ? origin : null,
          },
          'share_draft',
        );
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
  }, [scope, warning, origin]);

  async function publish() {
    if (
      !ready ||
      !address ||
      !origin ||
      !draft ||
      publishing.current ||
      invalidDate ||
      invalidDuration ||
      invalidPassword
    )
      return;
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
            local_port: Number(address.localPort ?? DEFAULT_LOCAL_PORT),
            title: title.trim(),
            days: days === 'date' || days === 'custom' ? 7 : Number(days),
            protected: protectedLink,
            access: {
              // A custom duration counts from the moment the link is created.
              expires:
                duration !== null
                  ? String(Date.now() + duration)
                  : expiry === null
                    ? null
                    : String(expiry),
              password: custom ? password : null,
              download,
              upload,
            },
          },
          'shared_link',
        ),
      );
      setPassword('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      publishing.current = false;
      setBusy(false);
    }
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

  if (link)
    return (
      <Panel title="Shared link" onClose={onClose}>
        <GalleryAddress link={link} />
      </Panel>
    );
  return (
    <Panel
      title={scope.kind === 'album' ? 'Share album' : 'Share photos'}
      onClose={onClose}
      busy={busy}
      action={
        <Button
          type="button"
          className="primary"
          disabled={
            !ready || busy || !title.trim() || invalidDate || invalidDuration || invalidPassword
          }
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
          <Grid templateColumns={{ base: '1fr', md: '1fr 1fr' }} gap="4">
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
                <option value="custom">Number of hours or days…</option>
                <option value="date">Choose a date…</option>
              </NativeSelect>
            </Field.Root>
          </Grid>
          {days === 'custom' && (
            <DurationInput
              label="Link lasts for"
              amount={amount}
              unit={unit}
              disabled={busy}
              onAmount={setAmount}
              onUnit={setUnit}
            />
          )}
          {days === 'date' && (
            <Field.Root required invalid={invalidDate} disabled={busy}>
              <Field.Label>Expiry date</Field.Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <Field.HelperText>
                Access ends at the end of this day in your time zone. Choose a date within one year.
              </Field.HelperText>
              {date && <Field.ErrorText>Choose today or a date within one year.</Field.ErrorText>}
            </Field.Root>
          )}
          <Grid templateColumns={{ base: '1fr', md: '1fr 1fr' }} gap="4">
            <Stack gap="2" p="4" borderWidth="1px" borderRadius="panel">
              <Text fontWeight="semibold">Password protection</Text>
              <Option
                label="Set a password"
                disabled={busy}
                value={custom}
                change={(v) => {
                  setCustom(v);
                  setProtected(false);
                  setPassword('');
                }}
              />
              {custom ? (
                <Field.Root required disabled={busy} invalid={!!password && invalidPassword}>
                  <Field.Label>Gallery password</Field.Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Field.HelperText>
                    At least 8 characters, up to 128 bytes. Send it separately. You can’t retrieve
                    it later.
                  </Field.HelperText>
                  <Field.ErrorText>Choose a longer password within the byte limit.</Field.ErrorText>
                </Field.Root>
              ) : (
                <Option
                  label="Require a generated passcode"
                  disabled={busy}
                  value={protectedLink}
                  change={setProtected}
                />
              )}
            </Stack>
            <Stack gap="2" p="4" borderWidth="1px" borderRadius="panel">
              <Text fontWeight="semibold">Guest permissions</Text>
              <Text fontSize="sm" color="fg.muted">
                Guests can always view and capture what they see.
              </Text>
              <Option
                label="Downloader: allow downloads"
                disabled={busy}
                value={download}
                change={setDownload}
              />
              <Option
                label="Provider: allow photo uploads"
                disabled={busy}
                value={upload}
                change={setUpload}
              />
              {upload && (
                <Text fontSize="sm" color="fg.muted">
                  Save uploads from Settings → Received photos before closing the app or switching
                  catalogs.
                </Text>
              )}
            </Stack>
          </Grid>
          <HostStatus address={address} ready={ready} />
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

export function GalleryAddress({ link }: { link: SharedLink }) {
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
      <Field.Root>
        <Field.Label>Gallery address</Field.Label>
        <Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
        <Field.HelperText>
          Use Copy link to send the full address for this gallery, including the part after #.
        </Field.HelperText>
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
        {typeof navigator.share === 'function' && (
          <Button
            type="button"
            onClick={async () => {
              try {
                await navigator.share({ title: link.title, url: link.url });
              } catch (e) {
                if (!(e instanceof DOMException && e.name === 'AbortError'))
                  setMessage('Could not share the address. Use Copy link instead.');
              }
            }}
          >
            Share gallery link
          </Button>
        )}
        {message && <Text role="status">{message}</Text>}
      </Flex>
    </Stack>
  );
}

function LinkInfo({ link }: { link: SharedLink }) {
  return (
    <Stack gap="2">
      <Text fontWeight="medium" overflowWrap="anywhere">
        {link.title}
      </Text>
      <Text fontSize="sm">
        {link.count === 1 ? '1 photo' : link.count + ' photos'} · Expires by{' '}
        {new Date(Number(link.expires)).toLocaleString()}
      </Text>
      <Text fontSize="sm" color="fg.muted">
        {link.download ? 'View and download' : 'View only'}
        {link.upload ? ' · Guests can upload photos' : ''}
        {link.passwordRequired ? ' · Password required' : ''}
      </Text>
      <GalleryAddress link={link} />
    </Stack>
  );
}

export function SharedLinks({ catalogId }: { catalogId: string | null }) {
  const [links, setLinks] = useState<SharedLink[] | null>(null);
  const activeLinks = links?.filter((link) => link.active) ?? [];
  const [inbox, setInbox] = useState<GuestUpload[] | null>(null);
  async function received(action: 'refresh' | 'open' | 'discard', id = '') {
    setBusy(true);
    setError('');
    try {
      if (action === 'open') {
        const result = await library({ kind: 'share_open_upload', id });
        if (result.kind !== 'done') throw new Error('Could not open the received photo.');
      } else {
        setInbox(
          await libraryData(
            action === 'discard' ? { kind: 'share_discard_upload', id } : { kind: 'share_inbox' },
            'share_inbox',
          ),
        );
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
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
      <Button disabled={busy} onClick={() => void received('refresh')}>
        Received photos
      </Button>
      {inbox && (
        <Panel
          title="Received photos"
          busy={busy}
          onClose={() => {
            setInbox(null);
            setError('');
          }}
        >
          <Text>
            Only you see these photos. Open a temporary JPEG and use Save As in your photo app to
            keep it. Unsaved uploads disappear when you close Stillharbour or switch catalogs.
          </Text>
          <Button disabled={busy} onClick={() => void received('refresh')}>
            Refresh uploads
          </Button>
          {!inbox.length && <Text>No photos received yet.</Text>}
          {inbox.map((photo, index) => (
            <Flex key={photo.id} gap="3" align="center" wrap="wrap">
              <Image
                src={'data:image/jpeg;base64,' + photo.preview}
                alt={'Received photo ' + (index + 1)}
                boxSize="20"
                objectFit="contain"
              />
              <Stack gap="2" flex="1" minW="0">
                <Text overflowWrap="anywhere">{photo.gallery}</Text>
                <Flex gap="2" wrap="wrap">
                  <Button disabled={busy} onClick={() => void received('open', photo.id)}>
                    Open copy
                  </Button>
                  <Button disabled={busy} onClick={() => void received('discard', photo.id)}>
                    Discard upload
                  </Button>
                </Flex>
              </Stack>
            </Flex>
          ))}
          {error && <Text role="alert">{error}</Text>}
        </Panel>
      )}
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
      {error && links === null && inbox === null && <Text role="alert">{error}</Text>}
      {links && (
        <Panel
          title="Shared links"
          busy={busy}
          onClose={() => {
            setLinks(null);
            setError('');
          }}
        >
          {activeLinks.length === 0 && <Text>No active links on this computer.</Text>}
          {activeLinks.map((link) => (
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
